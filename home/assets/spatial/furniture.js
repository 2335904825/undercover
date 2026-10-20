/* 家具方案独立于房屋结构；单位为米，坐标为房间内相对坐标。 */
var Furniture = (function () {
  var materials = {};
  var colors = { wood:0xc6b28b, pale:0xe0d4b8, fabric:0xe0e1d2, sage:0xaebda7, dark:0x34493e, white:0xf1f0e6, metal:0x7f897b, glass:0xb4cdc5, rug:0xd5d4bf };
  function mat(name) {
    if (!materials[name]) materials[name] = new THREE.MeshStandardMaterial({color:colors[name],roughness:name==='metal'?.42:.85,metalness:name==='metal'?.3:0});
    return materials[name];
  }
  function box(g,x,y,z,w,h,d,color) {
    var m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat(color||'wood'));
    m.position.set(x,y+h/2,z);m.castShadow=true;m.receiveShadow=true;g.add(m);return m;
  }
  function cylinder(g,x,y,z,r,h,color) {
    var m=new THREE.Mesh(new THREE.CylinderGeometry(r,r*.92,h,24),mat(color||'wood'));
    m.position.set(x,y+h/2,z);m.castShadow=true;m.receiveShadow=true;g.add(m);return m;
  }
  function item(parent,x,z,angle) {var g=new THREE.Group();g.position.set(x,.065,z);g.rotation.y=angle||0;parent.add(g);return g;}
  // 床的长向为局部 X，床头位于 +X。
  function bed(g,width) {
    box(g,0,.09,0,2.08,.23,width+.08,'wood');box(g,0,.32,0,2.02,.2,width,'white');
    box(g,1.03,.06,0,.10,.95,width+.12,'pale');box(g,-.25,.525,0,1.38,.065,width+.025,'sage');
    var count=width>1.2?2:1;
    for(var i=0;i<count;i++)box(g,.66,.525,(i-(count-1)/2)*(width/count),.44,.12,width/count-.12,'fabric');
    for(var s=-1;s<=1;s+=2)box(g,-.67,.594,s*(width/2-.11),.12,.006,.16,'pale');
  }
  function cabinet(g,w,d) {
    box(g,0,.03,0,w,2.13,d,'pale');box(g,0,0,0,w-.06,.06,d-.06,'wood');
    var n=Math.max(2,Math.round(w/.5));
    for(var i=1;i<n;i++)box(g,-w/2+w*i/n,.1,d/2+.002,.012,1.98,.007,'wood');
    for(var j=0;j<n;j++)box(g,-w/2+w*(j+.55)/n,.91,d/2+.018,.018,.28,.024,'metal');
  }
  function table(g,w,d,h) {
    h=h||.75;box(g,0,h-.055,0,w,.055,d,'pale');
    for(var x of [-w/2+.1,w/2-.1])for(var z of [-d/2+.1,d/2-.1])box(g,x,.02,z,.055,h-.075,.055,'wood');
  }
  function chair(g) {
    box(g,0,.43,0,.43,.055,.43,'pale');box(g,0,.49,.19,.43,.35,.055,'wood');
    for(var x of [-.17,.17])for(var z of [-.17,.17])box(g,x,.02,z,.035,.41,.035,'wood');
    box(g,0,.49,0,.36,.025,.34,'fabric');
  }
  function desk(g,w) {table(g,w,.55,.75);box(g,w/2-.23,.15,0,.4,.53,.46,'wood');box(g,-.25,.76,0,.4,.025,.27,'sage');}
  function sofa(g) {
    box(g,0,.08,0,.94,.18,2.65,'wood');box(g,-.36,.26,0,.18,.63,2.65,'fabric');
    for(var z of [-1.23,1.23])box(g,0,.26,z,.94,.5,.18,'fabric');
    for(var i=-1;i<=1;i++){box(g,.07,.27,i*.76,.72,.22,.72,'fabric');box(g,-.19,.49,i*.76,.24,.4,.7,'sage');}
  }
  function living(r,g,record) {
    var sofaZ=Math.min(2.2,r.d/2);
    sofa(item(g,.67,sofaZ));box(g,2.02,.058,sofaZ,2.35,.018,2.9,'rug');
    var coffee=item(g,2.02,sofaZ);table(coffee,.62,1.15,.38);cylinder(coffee,0,.38,0,.12,.055,'white');
    var tv=item(g,3.21,sofaZ);box(tv,0,.06,0,.36,.4,1.75,'wood');box(tv,0,.55,0,.055,.79,1.25,'dark');box(tv,0,.46,0,.12,.09,.25,'metal');
    record.items.push(['三人沙发','2.65 × 0.94'],['电视矮柜','1.75 × 0.36'],['茶几','1.15 × 0.62']);
    record.note='沙发与电视组织在客厅一侧，保留靠房间 A 一侧的入户、卧室与餐厅通路。地毯和色彩为搭配示意。';
  }
  function bedroom(r,g,record) {
    var compact=r.w<4;
    if(compact) {
      bed(item(g,1.33,r.d-.88,Math.PI),1.2);
      cabinet(item(g,1.65,.43,0),1.65,.6);
      record.items.push(['单人床','2.08 × 1.20'],['衣柜','1.65 × 0.60']);
      record.note='较小卧室采用 1.20 米单人床，床靠后侧，右侧保留进门空间；床与衣柜之间的净距需现场核实。';
    } else if(r.d>3) {
      bed(item(g,r.w-1.35,r.d/2),1.5);
      cabinet(item(g,1.5,.44),1.8,.6);
      desk(item(g,1.5,r.d-.42,Math.PI),1.35);
      chair(item(g,1.5,r.d-1.08,Math.PI));
      box(g,r.w-1.2,.07,.45,.45,.46,.43,'wood');
      record.items.push(['双人床','2.08 × 1.50'],['衣柜','1.80 × 0.60'],['书桌','1.35 × 0.55']);
      record.note='床头靠远离房门的一端；衣柜与书桌分置两侧，留出从现有房门到床侧的空间。';
    } else {
      bed(item(g,1.43,r.d/2,Math.PI),1.35);
      cabinet(item(g,r.w-.43,r.d/2,Math.PI/2),1.5,.6);
      record.items.push(['小双人床','2.08 × 1.35'],['衣柜','1.50 × 0.60']);
      record.note='床长顺着房间长边摆放，衣柜放在另一端，避免床长挤占 2.60 米短边。窄侧通行及门窗影响仍需实测确认。';
    }
  }
  function dining(r,g,record) {
    var x=r.w>6?4.75:2.2,z=1.1;
    table(item(g,x,z),1.4,.75);
    for(var dx of [-.43,.43]){chair(item(g,x+dx,z-.66,Math.PI));chair(item(g,x+dx,z+.66));}
    // 餐边柜放在远离通向卧室的主要门洞处。
    if(r.w>6){box(g,1.75,.06,.43,1.8,.78,.42,'pale');box(g,1.75,.84,.43,1.82,.03,.44,'white');}
    record.items.push(['四人餐桌','1.40 × 0.75'],['餐椅 × 4','0.43 × 0.43']);
    if(r.w>6)record.items.push(['餐边柜','1.80 × 0.42']);
    record.note=r.w>6?'餐桌靠近厨房所在一侧；原有客厅、楼梯、卫生间与后排房间的门洞均保留。椅子拉出后的通路需要结合实测净尺寸检查。':'餐桌置于餐厅中部，靠两端保留前后通行空间；拉椅与通向两间卧室的路线需现场复核。';
  }
  function kitchen(r,g,record) {
    var len=r.w-1.3,cx=.15+len/2,z=r.d-.43;
    box(g,cx,.1,z,len,.74,.62,'sage');box(g,cx,.84,z,len+.04,.055,.66,'white');
    for(var i=0;i<Math.floor(len/.55);i++)box(g,.2+i*.55,.18,z-.317,.008,.62,.008,'wood');
    box(g,1.03,.897,z,.57,.015,.40,'metal');box(g,1.03,.911,z,.43,.014,.28,'dark');
    box(g,1.03,.92,z+.17,.026,.23,.026,'metal');box(g,1.03,1.13,z+.10,.026,.025,.17,'metal');
    box(g,2.85,.897,z,.64,.018,.48,'dark');
    cylinder(g,2.69,.916,z,.115,.015,'metal');cylinder(g,3.01,.916,z,.115,.015,'metal');
    box(g,2.85,1.65,z+.08,.82,.12,.48,'metal');box(g,2.85,1.77,z+.14,.3,.43,.25,'metal');
    box(g,r.w-.54,.07,r.d-.52,.68,1.83,.7,'white');box(g,r.w-.54,1.36,r.d-.876,.63,.017,.018,'metal');
    record.items.push(['一字形操作台',len.toFixed(2)+' × 0.62'],['冰箱预留','0.68 × 0.70']);
    record.note='沿后侧布置洗、备、炒台面，入门位置保留。水槽、灶具、烟机与冰箱为方案位置，需核对实际外窗、排烟和上下水。';
  }
  function bath(r,g,record) {
    // 湿区与洁具只是建议设备，不修改隔墙或门洞。
    var showerX=r.w-.58,showerZ=r.d-.60;
    box(g,showerX,.06,showerZ,.86,.035,.88,'sage');
    var glassMat=new THREE.MeshStandardMaterial({color:colors.glass,transparent:true,opacity:.28,roughness:.14,depthWrite:false});
    var glass=new THREE.Mesh(new THREE.BoxGeometry(.025,1.85,.88),glassMat);glass.position.set(r.w-1.04,1,showerZ);g.add(glass);
    cylinder(g,r.w-.2,.8,showerZ,.015,1.15,'metal');box(g,r.w-.32,1.96,showerZ,.28,.025,.025,'metal');
    var head=cylinder(g,r.w-.44,1.91,showerZ,.105,.025,'metal');
    box(g,.46,.07,r.d-.37,.40,.62,.20,'white');
    var bowl=cylinder(g,.46,.08,r.d-.63,.23,.36,'white');bowl.scale.z=1.33;
    var seat=cylinder(g,.46,.44,r.d-.63,.235,.04,'pale');seat.scale.z=1.33;
    box(g,r.w-.48,.12,.40,.63,.65,.45,'wood');box(g,r.w-.48,.77,.4,.66,.055,.49,'white');
    var sink=cylinder(g,r.w-.48,.825,.4,.19,.045,'sage');sink.scale.z=.75;
    record.items.push(['淋浴区域','0.86 × 0.88'],['洗手柜','0.63 × 0.45'],['坐便器','体量示意']);
    record.note='保持卫生间门洞，示意洗手、如厕、淋浴分区；洁具类型与排水点位尚未核实，现状请以实拍为准。';
  }
  function populate(floor,parent) {
    var records={};
    floor.rooms.forEach(function(r){
      var record={items:[],note:''};records[r.key]=record;
      if(floor.roof)return;
      var g=item(parent,r.x,r.z);g.position.y=0;g.userData.roomKey=r.key;g.userData.floorId=floor.id;
      if(r.type==='room')bedroom(r,g,record);
      else if(r.type==='kitchen')kitchen(r,g,record);
      else if(r.type==='bath')bath(r,g,record);
      else if(r.type==='living'&&r.name==='客厅')living(r,g,record);
      else if(r.type==='living')dining(r,g,record);
      else record.note=r.type==='stair'?'楼梯保留原有区域，按实拍折返关系示意；踏步尺寸和上行方向待核。':'保持通行区域，不增加家具。';
    });return records;
  }
  return {populate:populate};
})();
