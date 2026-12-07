<#
.SYNOPSIS
    扫描目录中的疑似 API Key / 密钥 / 凭据，输出脱敏后的命中位置。
.DESCRIPTION
    默认扫描当前目录，可用 -Path 指定其他目录。发现疑似密钥时退出码为 1，
    未发现时退出码为 0。自动排除 .git、node_modules、压缩前端库及常见二进制格式；
    内嵌 base64 图片（data:image/ 行）视为误报源自动跳过。
.EXAMPLE
    ./tools/scan-secrets.ps1
.EXAMPLE
    ./tools/scan-secrets.ps1 -Path D:\Work\Project\20260828_Line_Cabin
#>
[CmdletBinding()]
param(
    [string]$Path = (Get-Location).Path
)

$ErrorActionPreference = 'Stop'

# 密钥正则（大小写不敏感）：常见云厂商/平台 Key、私钥块、key=value 赋值
$Pattern = @'
sk-[A-Za-z0-9_.\-]{12,}|AIza[0-9A-Za-z_-]{35}|AKIA[0-9A-Z]{16}|ghp_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{20,}|xox[baprs]-[A-Za-z0-9-]{10,}|BEGIN [A-Z ]*PRIVATE KEY|(?:api[_-]?key|apikey|access[_-]?token|secret|password|passwd)\s*[:=]\s*["'']?[^\s"'',;{}]{8,}
'@.Trim()

$Excludes = @(
    '--glob=!.git/**',
    '--glob=!node_modules/**',
    '--glob=!*.min.js',
    '--glob=!*.png', '--glob=!*.jpg', '--glob=!*.jpeg', '--glob=!*.gif', '--glob=!*.webp', '--glob=!*.bmp', '--glob=!*.ico',
    '--glob=!*.mp4', '--glob=!*.mov', '--glob=!*.avi', '--glob=!*.mkv',
    '--glob=!*.glb', '--glob=!*.skp', '--glob=!*.skb', '--glob=!*.dwg', '--glob=!*.dxf',
    '--glob=!*.xlsx', '--glob=!*.xls', '--glob=!*.docx', '--glob=!*.doc', '--glob=!*.pdf',
    '--glob=!*.zip', '--glob=!*.7z', '--glob=!*.rar', '--glob=!*.gz',
    '--glob=!*.dll', '--glob=!*.exe', '--glob=!*.pdb'
)

function Get-MaskedMatch {
    param([string]$MatchText)

    if ($MatchText -match '^-----BEGIN') { return '<PRIVATE-KEY-BLOCK>' }

    $eq = $MatchText.LastIndexOf('=')
    $colon = $MatchText.LastIndexOf(':')
    $sep = if ($eq -gt $colon) { $eq } else { $colon }

    if ($sep -ge 0 -and $sep -lt $MatchText.Length - 1) {
        $name = $MatchText.Substring(0, $sep + 1)
        $val = $MatchText.Substring($sep + 1).Trim('"', "'", ' ', "`t")
        if ($val.Length -le 2) { return $MatchText }
        if ($val.Length -le 12) { return $name + '***' }
        return $name + $val.Substring(0, 6) + '***' + $val.Substring($val.Length - 4)
    }

    if ($MatchText.Length -le 12) { return '***' }
    return $MatchText.Substring(0, 6) + '***' + $MatchText.Substring($MatchText.Length - 4)
}

$found = 0
$rg = Get-Command rg -ErrorAction SilentlyContinue

if ($rg) {
    $json = & rg --hidden --no-heading --json -i -e $Pattern $Excludes -- $Path 2>$null
    foreach ($line in $json) {
        if ([string]::IsNullOrWhiteSpace($line)) { continue }
        $obj = $line | ConvertFrom-Json -ErrorAction SilentlyContinue
        if (-not $obj -or $obj.type -ne 'match') { continue }
        $lineText = [string]$obj.data.lines.text
        if ($lineText -match 'data:image/' -or $lineText -match 'base64,') { continue }
        $file = [string]$obj.data.path.text
        $lineNo = [int]$obj.data.line_number
        foreach ($sm in $obj.data.submatches) {
            $found++
            $masked = Get-MaskedMatch -MatchText ([string]$sm.match.text)
            Write-Output ('{0}:{1}: {2}' -f $file, $lineNo, $masked)
        }
    }
}
else {
    $files = Get-ChildItem -LiteralPath $Path -Recurse -File -Force |
        Where-Object {
            if ($_.FullName -match '\\.git\\|\\node_modules\\') { return $false }
            if ($_.Extension -match '\.(min\.js|png|jpe?g|gif|webp|bmp|ico|mp4|mov|avi|mkv|glb|skp|skb|dwg|dxf|xlsx?|docx?|pdf|zip|7z|rar|gz|dll|exe|pdb)$') { return $false }
            return $true
        }
    foreach ($f in $files) {
        $hits = Select-String -LiteralPath $f.FullName -Pattern $Pattern -AllMatches -CaseSensitive:$false
        foreach ($h in $hits) {
            if ($h.Line -match 'data:image/' -or $h.Line -match 'base64,') { continue }
            foreach ($m in $h.Matches) {
                $found++
                $masked = Get-MaskedMatch -MatchText $m.Value
                Write-Output ('{0}:{1}: {2}' -f $f.FullName, $h.LineNumber, $masked)
            }
        }
    }
}

if ($found -gt 0) {
    Write-Output ("发现 {0} 处疑似密钥，请人工确认。若是示例/占位符等误报，可忽略。" -f $found)
    exit 1
}

Write-Output '未发现疑似密钥。'
exit 0
