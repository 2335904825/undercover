/* 房屋空间册：场景、选择、资料面板。现状数据与建议家具分层管理。 */
var TYPE={stair:{color:0xb4b6a7}};
var MAT={},pickables=[];
(function(){
  'use strict';
  var $=function(id){return document.getElementById(id);};
  var state={floor:'f1',mode:'furnished',view:'perspective',wall:.85,labels:true,dimensions:false,doors:true,gap:2.5,room:null};
  var scene,camera,renderer,controls,raycaster;
  var models=[],labels=[],materials={},selectionRing,toastTimer;
  var reduceMotion=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var floorCaptions={f1:'GROUND FLOOR / 01',f2:'SECOND FLOOR / 02',f3:'THIRD FLOOR / 03',f4:'ROOFTOP / 04',all:'THE WHOLE HOUSE'};
  var notes={
    f1:'两个卧室、一处客厅，以及连接厨房与楼梯的餐厅。保留入户侧的门廊退台。',
    f2:'四个卧室与前后公共空间，前阳台连接客厅；房间边界沿用项目原有布局。',
    f3:'与二层相同的房间划分，单独使用三层实拍资料，层高沿用 3.12 米。',
    f4:'保留露台、周边女儿墙和楼梯间出屋面。屋面尺寸沿用项目模型。'
  };
  function escapeText(s){return String(s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
  function material(color){var key=String(color);if(!materials[key])materials[key]=new THREE.MeshStandardMaterial({color:color,roughness:.9});return materials[key];}
  function box(parent,x,y,z,w,h,d,color){var m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),typeof color==='number'?material(color):color);m.position.set(x,y+h/2,z);m.castShadow=true;m.receiveShadow=true;parent.add(m);return m;}
  function stroke(parent,points,color){var geom=new THREE.BufferGeometry().setFromPoints(points.map(function(p){return new THREE.Vector3(p[0],p[1],p[2]);}));var line=new THREE.Line(geom,new THREE.LineBasicMaterial({color:color}));parent.add(line);return line;}
  function initMaterials(){
    MAT.wall=material(0xecece1);MAT.door=material(0xc6b594);MAT.winFrame=material(0x7f8b7a);
    MAT.glass=new THREE.MeshStandardMaterial({color:0xc7d6cd,transparent:true,opacity:.2,roughness:.15,depthWrite:false});
    MAT.winGlass=MAT.glass;MAT.metal=material(0xa8afa6);MAT.roofDoor=material(0x667568);MAT.trim=material(0xe6e4d8);MAT.coping=material(0xb2b5a8);
  }
  function registerCutMeshes(group){
    var meshes=[];
    group.traverse(function(m){
      if(!m.isMesh||!m.geometry.parameters.height)return;
      var h=m.geometry.parameters.height;
      meshes.push({mesh:m,bottom:m.position.y-h/2,top:m.position.y+h/2,height:h});
      m.userData.isDoor=(m.material===MAT.door);
    });return meshes;
  }
  function labelRoom(f,r){
    // 狭窄过道仍可在右侧列表选择，避免标签覆盖卧室与楼梯。
    if(r.type==='hall'||(r.type==='balcony'&&r.w<1))return;
    var el=document.createElement('button');el.className='room-label';el.innerHTML=escapeText(r.name)+'<small hidden>'+escapeText(r.dim)+'</small>';
    el.onclick=function(){selectRoom(f.id,r.key);};el.setAttribute('aria-label',f.name+' '+r.name+'，查看资料');$('labels').appendChild(el);
    labels.push({el:el,floor:f,room:r,point:new THREE.Vector3(r.x+r.w/2,.2,r.z+r.d/2)});
  }
  function dimensionText(parent,text,x,z){
    var canvas=document.createElement('canvas');canvas.width=512;canvas.height=90;
    var ctx=canvas.getContext('2d');ctx.font='36px Georgia';ctx.textAlign='center';ctx.fillStyle='#7b8475';ctx.fillText(text,256,58);
    var tex=new THREE.CanvasTexture(canvas);var m=new THREE.Sprite(new THREE.SpriteMaterial({map:tex,transparent:true,depthTest:false}));m.position.set(x,.15,z);m.scale.set(2.8,.49,1);parent.add(m);
  }
  function dimensions(parent){
    var g=new THREE.Group();parent.add(g);
    stroke(g,[[0,.1,-.48],[10.6,.1,-.48]],0xa1aa98);
    stroke(g,[[-.48,.1,0],[-.48,.1,10.9]],0xa1aa98);
    [0,10.6].forEach(function(x){stroke(g,[[x,.1,-.7],[x,.1,-.3]],0xa1aa98);});
    [0,10.9].forEach(function(z){stroke(g,[[-.7,.1,z],[-.3,.1,z]],0xa1aa98);});
    dimensionText(g,'10.60 m',5.3,-.85);dimensionText(g,'10.90 m',-.95,5.45);return g;
  }
  function floorPlate(parent,f){
    // 楼板在楼梯区域留示意洞口，整栋查看时不会用实心板封住上下行关系。
    var shape=new THREE.Shape();shape.moveTo(0,0);shape.lineTo(10.6,0);shape.lineTo(10.6,10.9);shape.lineTo(0,10.9);shape.closePath();
    var stair=f.rooms.find(function(r){return r.type==='stair';});
    if(f.id!=='f1'&&stair){
      var hole=new THREE.Path(),x=stair.x+.18,z=stair.z+.18,w=stair.w-.36,d=stair.d-.36;
      hole.moveTo(x,z);hole.lineTo(x,z+d);hole.lineTo(x+w,z+d);hole.lineTo(x+w,z);hole.closePath();shape.holes.push(hole);
    }
    var geo=new THREE.ExtrudeGeometry(shape,{depth:.16,bevelEnabled:false,steps:1});geo.rotateX(Math.PI/2);
    var m=new THREE.Mesh(geo,material(0xd8d8ca));m.position.z=0;m.receiveShadow=true;m.castShadow=true;parent.add(m);
  }
  function stairModel(parent,r,height){
    var g=new THREE.Group();parent.add(g);
    var start=r.x+.9,end=r.x+r.w-.88,run=end-start,n=10,lane=(r.d-.4)/2;
    // 入口侧低层梯段 + 远侧返回梯段；只表达折返关系。
    box(g,r.x+.5,.02,r.z+r.d/2,.76,.07,r.d-.25,0xbac0b2);
    for(var i=0;i<n;i++){
      var h=height/2*(i+1)/n;
      box(g,start+(i+.5)*run/n,.03,r.z+r.d-.18-lane/2,run/n+.012,h,lane,0xb7bcb0);
      var upper=height/2+height/2*(i+1)/n;
      box(g,end-(i+.5)*run/n,upper-.12,r.z+.18+lane/2,run/n+.01,.12,lane,0xc8ccbf);
    }
    box(g,r.x+r.w-.47,height/2-.1,r.z+r.d/2,.76,.14,r.d-.28,0xb7bcb0);
    box(g,r.x+.49,height-.1,r.z+.18+lane/2,.76,.14,lane,0xc8ccbf);
    return g;
  }
  function buildModel(f){
    var root=new THREE.Group(),arch=new THREE.Group(),furniture=new THREE.Group(),surfaces=new THREE.Group();
    scene.add(root);root.add(surfaces,arch,furniture);floorPlate(surfaces,f);
    var floorColor={living:0xe0e0d2,room:0xd7ddcb,kitchen:0xe3dfd0,bath:0xd1ded5,stair:0xc3c8bb,hall:0xe3e4d8,balcony:0xdadccd,terrace:0xd5d9ce};
    if(f.roof){
      // 露台地面由楼板表示，防止再用完整平板封住楼梯洞口。
      [[5.3,0,10.6,.16],[5.3,10.9,10.6,.16],[0,5.45,.16,10.9],[10.6,5.45,.16,10.9]].forEach(function(e){box(arch,e[0],0,e[1],e[2],1.1,e[3],MAT.wall);});
      buildStairHead(arch,0,f.rooms[1]);
      var roofPick=new THREE.Mesh(new THREE.PlaneGeometry(10.3,10.6),new THREE.MeshBasicMaterial({visible:false,side:THREE.DoubleSide}));
      roofPick.rotation.x=-Math.PI/2;roofPick.position.set(5.3,.015,5.45);roofPick.userData={floorId:f.id,roomKey:f.rooms[0].key};root.add(roofPick);pickables.push(roofPick);
    }else{
      f.rooms.forEach(function(r){
        if(r.type!=='stair'){
          var slab=box(surfaces,r.x+r.w/2,.005,r.z+r.d/2,r.w-.17,.025,r.d-.17,floorColor[r.type]);
          slab.userData={floorId:f.id,roomKey:r.key};pickables.push(slab);
          // 细分缝仅表达地面尺度，不能当作实际铺砖尺寸。
          if(r.type!=='room')for(var x=r.x+.8;x<r.x+r.w-.2;x+=.8)stroke(surfaces,[[x,.033,r.z+.1],[x,.033,r.z+r.d-.1]],0xd2d5c7);
          if(r.type!=='room')for(var z=r.z+.8;z<r.z+r.d-.2;z+=.8)stroke(surfaces,[[r.x+.1,.033,z],[r.x+r.w-.1,.033,z]],0xd2d5c7);
        }else{
          var steps=stairModel(root,r,f.wallH);steps.traverse(function(o){if(o.isMesh){o.userData={floorId:f.id,roomKey:r.key};pickables.push(o);}});
        }
      });
      buildWalls(f.rooms.filter(function(r){return r.type!=='balcony';}),f.wallH,MAT.wall,.16,0,arch,f.openings,f.windows);
      buildBalconyWalls(f.rooms.filter(function(r){return r.type==='balcony';}),arch,f);
    }
    var furnitureInfo=Furniture.populate(f,furniture);
    furniture.traverse(function(o){if(!o.isMesh)return;var p=o;while(p&&!p.userData.roomKey)p=p.parent;if(p){o.userData={floorId:f.id,roomKey:p.userData.roomKey};pickables.push(o);}});
    f.rooms.forEach(function(r){labelRoom(f,r);});
    var model={floor:f,root:root,arch:arch,furniture:furniture,info:furnitureInfo,dimensions:dimensions(root),cut:f.roof?[]:registerCutMeshes(arch)};
    models.push(model);return model;
  }
  function getModel(id){return models.find(function(m){return m.floor.id===id;});}
  function visibleObject(o){while(o){if(!o.visible)return false;o=o.parent;}return true;}
  function applyState(fit){
    models.forEach(function(m,i){
      m.root.visible=state.floor==='all'||state.floor===m.floor.id;
      m.root.position.y=state.floor==='all'?m.floor.baseY+i*state.gap:0;
      m.furniture.visible=state.mode==='furnished';m.dimensions.visible=state.dimensions&&state.floor!=='all';
      var cap=state.wall==='full'?m.floor.wallH:Number(state.wall);
      m.cut.forEach(function(c){var h=Math.max(0,Math.min(cap,c.top)-c.bottom);c.mesh.visible=h>.001;
        if(c.mesh.userData.isDoor)c.mesh.visible=c.mesh.visible&&state.doors&&state.wall==='full';
        if(c.mesh.visible){c.mesh.scale.y=h/c.height;c.mesh.position.y=c.bottom+h/2;}
      });
    });
    document.querySelectorAll('[data-floor]').forEach(function(b){var active=b.dataset.floor===state.floor;b.classList.toggle('active',active);b.setAttribute('aria-pressed',active);});
    document.querySelectorAll('[data-mode]').forEach(function(b){var active=b.dataset.mode===state.mode;b.classList.toggle('active',active);b.setAttribute('aria-pressed',active);});
    document.querySelectorAll('[data-view]').forEach(function(b){var active=b.dataset.view===state.view;b.classList.toggle('active',active);b.setAttribute('aria-pressed',active);});
    $('explodeRow').hidden=state.floor!=='all';$('floorCaption').textContent=floorCaptions[state.floor];
    var name=state.floor==='all'?'整栋房屋':getModel(state.floor).floor.name;
    $('sceneTitle').textContent=name+' · '+(state.mode==='existing'?'现状示意':'家具布置');
    $('sceneSubtitle').textContent=state.floor==='all'?'逐层展开，查看房间的上下关系。':state.mode==='existing'?'房间与门洞沿用项目模型，现场细节请对照实拍。':'保留房间与门洞，探索家具的摆放。';
    if(selectionRing){selectionRing.parent.remove(selectionRing);selectionRing.geometry.dispose();selectionRing.material.dispose();selectionRing=null;}
    if(state.room){var m=getModel(state.floor),r=m.floor.rooms.find(function(r){return r.key===state.room;});if(r){selectionRing=stroke(m.root,[[r.x+.12,.065,r.z+.12],[r.x+r.w-.12,.065,r.z+.12],[r.x+r.w-.12,.065,r.z+r.d-.12],[r.x+.12,.065,r.z+r.d-.12],[r.x+.12,.065,r.z+.12]],0x788969);}}
    renderPanel();if(fit)fitCamera();
  }
  function fitCamera(){
    var all=state.floor==='all',height=all?9.57+state.gap*3:0;
    controls.target.set(5.3,all?height/2:.55,5.45);
    var target=controls.target;
    if(state.view==='top'){camera.position.set(target.x,target.y+40,target.z-.01);}
    else{camera.up.set(0,1,0);camera.position.set(target.x-17,target.y+21,target.z-25);}
    camera.zoom=1;camera.lookAt(target);controls.update();resize();
  }
  function resize(){
    if(!renderer)return;
    var w=$('viewport').clientWidth,h=$('viewport').clientHeight,aspect=w/h;
    var half=state.floor==='all'?Math.max(11+(state.gap*1.2),9/aspect):Math.max(8.5,8.8/aspect);
    camera.left=-half*aspect;camera.right=half*aspect;camera.top=half;camera.bottom=-half;camera.updateProjectionMatrix();renderer.setSize(w,h);
  }
  function sourceDetail(r){
    return '<details class="source-note"><summary>尺寸与还原依据</summary><p>'+escapeText(r.src||'沿用项目原有模型。')+'</p><p>尺寸为项目归整值，不是已核实的室内净尺寸；门洞位置沿用原版。外窗暂未定位，楼梯踏步为示意。</p></details>';
  }
  function roomRows(f){return '<div class="room-list">'+f.rooms.map(function(r){return '<button class="room-row" data-room="'+r.key+'"><i></i><span>'+escapeText(r.name)+'</span><small>'+escapeText(r.dim.replace(' m',''))+'</small></button>';}).join('')+'</div>';}
  function renderPanel(){
    var panel=$('panel');
    if(state.floor==='all'){
      panel.innerHTML='<div class="eyebrow">HOUSE AT A GLANCE</div><h2 class="panel-title">层层展开，<br>看见整栋房子。</h2><p class="panel-intro">三层居住空间与楼顶。点击楼层进入，查看房间、建议家具与实拍。</p><div class="metrics"><div><strong>10.6 × 10.9</strong><span>归整外轮廓 / m</span></div><div><strong>3 + 1</strong><span>居住层 + 楼顶</span></div></div><div class="section-title">楼层索引<span>进入单层</span></div><div class="room-list">'+FLOORS.map(function(f){return '<button class="room-row" data-enter-floor="'+f.id+'"><span>'+escapeText(f.name)+'</span><small>'+f.tag+' ↗</small></button>';}).join('')+'</div><p class="room-note">展开间距可在“显示设置”中调整。点击单层后，模型会回到同一观察高度。</p><button class="exterior-button" id="exteriorPhotos">查看房屋外观实拍</button>';
    }else{
      var m=getModel(state.floor),f=m.floor,r=state.room?f.rooms.find(function(r){return r.key===state.room;}):null;
      if(!r){
        panel.innerHTML='<div class="eyebrow">'+floorCaptions[f.id]+'</div><h2 class="panel-title">'+(state.mode==='existing'?'先看清空间。':'让日常，有处安放。')+'</h2><p class="panel-intro">'+notes[f.id]+'</p><div class="metrics"><div><strong>10.6 × 10.9</strong><span>归整外轮廓 / m</span></div><div><strong>'+f.wallH.toFixed(2)+' <small>m</small></strong><span>'+(f.roof?'女儿墙示意高度':'项目层高')+'</span></div></div><div class="section-title">空间索引<span>点击查看实拍</span></div>'+roomRows(f)+'<div class="section-title">'+(state.mode==='existing'?'关于现状模型':'关于这版布置')+'</div><p class="room-note">'+(state.mode==='existing'?'保留房间边界与既有门洞。外窗定位和楼梯细部尚未核实，材质使用统一浅色表达，实物以照片为准。':f.roof?'楼顶没有新增家具，保留原有露台与楼梯间。':'家具是新增建议，房屋结构保持原样。卧室按空间大小配置床柜，通道与阳台保持留空。')+'</p><button class="exterior-button" id="exteriorPhotos">查看房屋外观实拍</button><details class="source-note"><summary>资料与尺寸说明</summary><p>本模型沿用项目归整数据。用于理解空间，实际选购家具前需复核净尺寸。</p></details>';
      }else{
        var info=m.info[r.key]||{items:[],note:''};
        panel.innerHTML='<button class="back" id="backToFloor">← 返回'+escapeText(f.name)+'</button><div class="eyebrow">'+f.tag+' / '+(state.mode==='existing'?'EXISTING SPACE':'FURNITURE STUDY')+'</div><h2 class="panel-title">'+escapeText(r.name)+'</h2><div class="room-measure">'+escapeText(r.dim)+'<small>项目归整尺寸 · 非实测净尺寸</small></div>'+(state.mode==='furnished'?'<div class="section-title">建议家具<span>单位 / m</span></div>'+(info.items.length?'<ul class="furniture-list">'+info.items.map(function(a){return '<li><span>'+escapeText(a[0])+'</span><small>'+escapeText(a[1])+'</small></li>';}).join('')+'</ul>':'<p class="room-note">此处不增加家具。</p>')+'<p class="room-note">'+escapeText(info.note)+'</p>':'<p class="room-note">查看实拍，对照房间形态、门洞与装修现状。</p>')+'<div class="section-title">现场实拍<span>'+r.photos.length+' 张</span></div>'+photoMarkup(r.photos,r.name)+sourceDetail(r);
      }
    }
    panel.querySelectorAll('[data-room]').forEach(function(b){b.onclick=function(){selectRoom(state.floor,b.dataset.room);};});
    panel.querySelectorAll('[data-enter-floor]').forEach(function(b){b.onclick=function(){setFloor(b.dataset.enterFloor);};});
    if($('backToFloor'))$('backToFloor').onclick=function(){state.room=null;applyState(false);};
    if($('exteriorPhotos'))$('exteriorPhotos').onclick=showExterior;
    bindPhotos(panel);
  }
  function photoUrl(path){return 'assets/photos/'+path.split('/').map(encodeURIComponent).join('/');}
  function photoMarkup(photos,name){
    if(!photos.length)return '<p class="empty-photos">项目中没有为此空间单独归档的照片，可查看相邻房间的实拍。</p>';
    return '<div class="photo-grid">'+photos.map(function(p,i){return '<button data-photo="'+escapeText(p)+'" data-photo-title="'+escapeText(name+' · 视角 '+(i+1))+'" aria-label="放大'+escapeText(name)+'实拍 '+(i+1)+'"><img loading="lazy" src="'+photoUrl(p)+'" alt="'+escapeText(name)+'实拍 '+(i+1)+'"></button>';}).join('')+'</div>';
  }
  function bindPhotos(parent){
    parent.querySelectorAll('[data-photo]').forEach(function(b){b.onclick=function(){$('largePhoto').src=photoUrl(b.dataset.photo);$('largePhoto').alt=b.dataset.photoTitle;$('photoTitle').textContent=b.dataset.photoTitle;$('photoDialog').showModal();};});
    parent.querySelectorAll('.photo-grid img').forEach(function(img){img.onerror=function(){var message=document.createElement('span');message.className='empty-photos';message.textContent='照片未能加载';img.replaceWith(message);};});
  }
  function showExterior(){
    $('panel').innerHTML='<button class="back" id="backFromExterior">← 返回空间索引</button><div class="eyebrow">ON SITE / EXTERIOR</div><h2 class="panel-title">房子的四个角。</h2><p class="panel-intro">现场外观照片，独立于模型中的简化表达。</p><div class="section-title">外观实拍<span>4 张</span></div>'+photoMarkup(EXTERIOR.photos,'房屋外观');
    $('backFromExterior').onclick=renderPanel;bindPhotos($('panel'));
  }
  function setFloor(id){state.floor=id;state.room=null;applyState(true);}
  function selectRoom(floor,key){var changed=state.floor!==floor;state.floor=floor;state.room=key;applyState(changed);}
  function updateLabels(){
    var w=$('viewport').clientWidth,h=$('viewport').clientHeight,occupied=[];
    // 选中项优先，逐项避让，不用重叠文字遮挡模型。
    var ordered=labels.slice().sort(function(a,b){return (b.room.key===state.room?1:0)-(a.room.key===state.room?1:0);});
    ordered.forEach(function(l){
      var m=getModel(l.floor.id);l.el.hidden=!state.labels||!m.root.visible||state.floor==='all';if(l.el.hidden)return;
      var p=l.point.clone();p.y+=m.root.position.y;p.project(camera);
      var x=(p.x*.5+.5)*w,y=(-p.y*.5+.5)*h;
      if(p.z< -1||p.z>1||x<35||x>w-35||y<155||y>h-88){l.el.hidden=true;return;}
      var dims=l.el.querySelector('small');dims.hidden=!state.dimensions;
      var width=l.el.offsetWidth||70,height=l.el.offsetHeight||30;
      var rect={x:x-width/2-3,y:y-height/2-3,w:width+6,h:height+6};
      if(occupied.some(function(o){return rect.x<o.x+o.w&&rect.x+rect.w>o.x&&rect.y<o.y+o.h&&rect.y+rect.h>o.y;})){l.el.hidden=true;return;}
      occupied.push(rect);l.el.style.left=x+'px';l.el.style.top=y+'px';l.el.classList.toggle('selected',state.room===l.room.key);l.el.classList.toggle('dimmed',!!state.room&&state.room!==l.room.key);
    });
  }
  function toast(text){clearTimeout(toastTimer);$('toast').textContent=text;$('toast').hidden=false;toastTimer=setTimeout(function(){$('toast').hidden=true;},4000);}
  function exportView(){
    try{
      renderer.render(scene,camera);updateLabels();
      var source=renderer.domElement,canvas=document.createElement('canvas');canvas.width=source.width;canvas.height=source.height;
      var ctx=canvas.getContext('2d'),ratio=source.width/$('viewport').clientWidth;ctx.drawImage(source,0,0);ctx.scale(ratio,ratio);
      var w=$('viewport').clientWidth,h=$('viewport').clientHeight;
      ctx.fillStyle='#273f36';ctx.font='24px SimSun';ctx.fillText('房屋空间册 / '+$('sceneTitle').textContent,26,39);
      ctx.fillStyle='#737d6c';ctx.font='11px Microsoft YaHei';ctx.fillText('项目归整尺寸 · 门窗及楼梯细部待核 · 家具为建议布置',26,h-20);
      labels.forEach(function(l){if(l.el.hidden)return;var x=parseFloat(l.el.style.left),y=parseFloat(l.el.style.top);ctx.font='12px Microsoft YaHei';ctx.textAlign='center';var width=ctx.measureText(l.room.name).width+18;ctx.fillStyle='#fafaf3eb';ctx.fillRect(x-width/2,y-12,width,25);ctx.fillStyle='#273f36';ctx.fillText(l.room.name,x,y+5);});
      canvas.toBlob(function(blob){if(!blob){toast('导出失败，请重试。');return;}var a=document.createElement('a'),url=URL.createObjectURL(blob);a.href=url;a.download='房屋空间册-'+state.floor+'-'+state.mode+'.png';a.click();setTimeout(function(){URL.revokeObjectURL(url);},10000);toast('当前视图已保存为 PNG 图片。');},'image/png');
    }catch(e){toast('保存失败：'+e.message);}
  }
  function bindUI(){
    document.querySelectorAll('[data-floor]').forEach(function(b){b.onclick=function(){setFloor(b.dataset.floor);};});
    document.querySelectorAll('[data-mode]').forEach(function(b){b.onclick=function(){state.mode=b.dataset.mode;applyState(false);};});
    document.querySelectorAll('[data-view]').forEach(function(b){b.onclick=function(){state.view=b.dataset.view;applyState(true);};});
    $('wallHeight').onchange=function(e){state.wall=e.target.value;applyState(false);};
    $('labelToggle').onchange=function(e){state.labels=e.target.checked;};
    $('dimensionToggle').onchange=function(e){state.dimensions=e.target.checked;applyState(false);};
    $('doorToggle').onchange=function(e){state.doors=e.target.checked;applyState(false);};
    $('explode').oninput=function(e){state.gap=Number(e.target.value);applyState(false);resize();var y=(9.57+state.gap*3)/2;camera.position.y+=y-controls.target.y;controls.target.y=y;controls.update();};
    $('settingsButton').onclick=function(){var open=$('settings').hidden;$('settings').hidden=!open;$('settingsButton').setAttribute('aria-expanded',open);};
    $('zoomIn').onclick=function(){camera.zoom=Math.min(3,camera.zoom*1.2);camera.updateProjectionMatrix();};
    $('zoomOut').onclick=function(){camera.zoom=Math.max(.45,camera.zoom/1.2);camera.updateProjectionMatrix();};
    $('resetCamera').onclick=fitCamera;$('saveButton').onclick=exportView;$('sourceButton').onclick=function(){$('sourceDialog').showModal();};
    document.querySelectorAll('[data-close]').forEach(function(b){b.onclick=function(){$(b.dataset.close).close();};});
    document.querySelectorAll('dialog').forEach(function(d){d.addEventListener('click',function(e){if(e.target===d){var r=d.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)d.close();}});});
    document.addEventListener('keydown',function(e){if(e.key==='Escape'){$('settings').hidden=true;$('settingsButton').setAttribute('aria-expanded','false');}});
    var pointer=null;
    renderer.domElement.addEventListener('pointerdown',function(e){if(e.button===0)pointer={x:e.clientX,y:e.clientY};});
    renderer.domElement.addEventListener('pointerup',function(e){
      if(!pointer||Math.hypot(e.clientX-pointer.x,e.clientY-pointer.y)>5){pointer=null;return;}pointer=null;
      var rect=renderer.domElement.getBoundingClientRect(),p=new THREE.Vector2((e.clientX-rect.left)/rect.width*2-1,-(e.clientY-rect.top)/rect.height*2+1);
      raycaster.setFromCamera(p,camera);var hits=raycaster.intersectObjects(pickables.filter(visibleObject),false);
      if(hits.length){var d=hits[0].object.userData;selectRoom(d.floorId,d.roomKey);}else{state.room=null;applyState(false);}
    });
    renderer.domElement.addEventListener('pointercancel',function(){pointer=null;});
  }
  function showError(e){$('loading').hidden=true;$('error').hidden=false;$('errorDetail').textContent=e.message||String(e);}
  function init(){
    if(!window.THREE||!THREE.OrbitControls)throw new Error('未找到本地三维组件。请保持此页面与 assets 文件夹在同一目录。');
    scene=new THREE.Scene();scene.background=new THREE.Color(0xeeeee8);initMaterials();
    camera=new THREE.OrthographicCamera(-12,12,9,-9,.1,200);
    renderer=new THREE.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2));
    renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
    if(THREE.sRGBEncoding)renderer.outputEncoding=THREE.sRGBEncoding;
    renderer.setClearColor(0xeeeee8);$('viewport').insertBefore(renderer.domElement,$('viewport').firstChild);
    controls=new THREE.OrbitControls(camera,renderer.domElement);controls.enableDamping=!reduceMotion;controls.dampingFactor=.08;controls.maxPolarAngle=Math.PI*.49;controls.minZoom=.45;controls.maxZoom=3;
    scene.add(new THREE.HemisphereLight(0xfffff1,0xc1c9b8,.8));
    var sun=new THREE.DirectionalLight(0xfff7e9,.8);sun.position.set(-5,28,-15);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);sun.shadow.camera.left=-22;sun.shadow.camera.right=22;sun.shadow.camera.top=26;sun.shadow.camera.bottom=-22;sun.shadow.camera.far=90;sun.shadow.bias=-.0005;sun.shadow.normalBias=.025;scene.add(sun);
    var fill=new THREE.DirectionalLight(0xe8eee1,.35);fill.position.set(18,15,20);scene.add(fill);
    var ground=new THREE.Mesh(new THREE.PlaneGeometry(300,300),material(0xeeeee8));ground.rotation.x=-Math.PI/2;ground.position.y=-.22;ground.receiveShadow=true;scene.add(ground);
    raycaster=new THREE.Raycaster();FLOORS.forEach(buildModel);bindUI();applyState(true);
    new ResizeObserver(resize).observe($('viewport'));
    renderer.domElement.addEventListener('webglcontextlost',function(e){e.preventDefault();showError(new Error('三维绘图连接中断，请刷新页面重新加载。'));});
    function frame(){requestAnimationFrame(frame);controls.update();renderer.render(scene,camera);updateLabels();}
    frame();$('loading').hidden=true;
  }
  try{init();}catch(e){console.error(e);showError(e);}
})();
