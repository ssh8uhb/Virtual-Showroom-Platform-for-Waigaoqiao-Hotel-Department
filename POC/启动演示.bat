@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo ============================================
echo  室内设计平台 POC 演示 - 正在启动本地服务...
echo ============================================
node "%~dp0.poc_build\serve_demo.mjs"
pause
