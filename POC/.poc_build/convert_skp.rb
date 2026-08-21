# -*- coding: utf-8 -*-
require 'json'

SRC = 'D:/Work/Project/20260807_外高桥造船酒店内装项目/FIles/测试模型/Test_001.skp'
OUT = 'D:/Work/Project/20260807_外高桥造船酒店内装项目/POC/演示/models/Test_001_raw.glb'
CAM = 'D:/Work/Project/20260807_外高桥造船酒店内装项目/POC/.poc_build/test_001_camera.json'
LOG = 'D:/Work/Project/20260807_外高桥造船酒店内装项目/POC/.poc_build/convert_skp.log'

def log(m)
  File.open(LOG, 'a') { |f| f.puts(m) }
end

begin
  log("start #{Time.now.to_s}")
  ok = Sketchup.open_file(SRC)
  log("open_file=#{ok}")
  model = Sketchup.active_model
  log("model=#{model ? model.title : 'nil'}")
  if model
    names = model.pages.map { |p| p.name }
    log("pages=#{names.join('|')}")
    page = model.pages['效果图角度']
    log("page_found=#{!page.nil?}")
    if page
      begin
        page.use
      rescue
        model.pages.selected_page = page
      end
      Sketchup.active_view.refresh
    end
    view = model.active_view
    cam = view.camera
    eye = cam.eye
    target = cam.target
    up = cam.up
    fov = cam.fov
    log("cam eye=#{eye.x},#{eye.y},#{eye.z} target=#{target.x},#{target.y},#{target.z} up=#{up.x},#{up.y},#{up.z} fov=#{fov}")
    File.write(CAM, JSON.generate({
      'name' => page ? page.name : '',
      'eye' => [eye.x.to_f, eye.y.to_f, eye.z.to_f],
      'target' => [target.x.to_f, target.y.to_f, target.z.to_f],
      'up' => [up.x.to_f, up.y.to_f, up.z.to_f],
      'fov' => fov.to_f
    }))
    res = model.export(OUT)
    log("export=#{res}")
    log("glb_exists=#{File.exist?(OUT)}")
  end
  log("done #{Time.now.to_s}")
rescue => e
  log("ERROR #{e.class}: #{e.message}")
  log(e.backtrace.join("\n")) if e.backtrace
ensure
  Sketchup.send_action('quit_application:')
end
