// 复用原项目墙体开洞、阳台与屋顶建模函数。
function mergeIntervals(arr){
  if(!arr.length) return [];
  arr.sort(function(a,b){ return a[0]-b[0]; });
  var out = [[arr[0][0], arr[0][1]]];
  for(var i=1;i<arr.length;i++){
    var last = out[out.length-1];
    if(arr[i][0] <= last[1] + 0.001) last[1] = Math.max(last[1], arr[i][1]);
    else out.push([arr[i][0], arr[i][1]]);
  }
  return out;
}
/* 半圆筒（拱形）几何：半圆沿 Z 轴挤出、拱面朝上；绕 Y 轴 90° 即转为沿 X 轴 */
function archGeo(radius, length, seg){
  var s = new THREE.Shape();
  s.absarc(0, 0, radius, 0, Math.PI, false);           /* 上半圆 */
  var g = new THREE.ExtrudeGeometry(s, { depth: length, bevelEnabled:false, curveSegments:(seg||16) });
  g.translate(0, 0, -length/2);                        /* 沿挤出轴居中 */
  return g;
}

function carveSegment(axis, fixed, iv, openings){
  var gaps = [];
  (openings||[]).forEach(function(d){
    if(d.axis !== axis) return;
    if(Math.abs(d.at - fixed) > 0.03) return;
    var c0 = d.center - d.width/2, c1 = d.center + d.width/2;
    if(c1 <= iv[0] || c0 >= iv[1]) return;
    gaps.push([Math.max(c0, iv[0]), Math.min(c1, iv[1])]);
  });
  if(!gaps.length) return [iv];
  gaps.sort(function(a,b){ return a[0]-b[0]; });
  var out = [], cur = iv[0];
  gaps.forEach(function(g){
    if(g[0] > cur + 0.001) out.push([cur, g[0]]);
    cur = Math.max(cur, g[1]);
  });
  if(cur < iv[1] - 0.001) out.push([cur, iv[1]]);
  return out;
}

/* 一段实心墙（可只占某高度区间，用于窗台/窗楣/门楣） */
function addWallSolid(horiz, fixed, a, b, y0, y1, yBase, group, mat, t){
  var len = b - a, hh = y1 - y0;
  if(len <= 0.01 || hh <= 0.01) return;
  var m = new THREE.Mesh(
    horiz ? new THREE.BoxGeometry(len + t, hh, t) : new THREE.BoxGeometry(t, hh, len + t), mat);
  if(horiz) m.position.set((a+b)/2, yBase + y0 + hh/2, fixed);
  else      m.position.set(fixed, yBase + y0 + hh/2, (a+b)/2);
  m.castShadow = true; m.receiveShadow = true;
  group.add(m);
}

/* 门窗构件：kind = 'win' 窗 | 'door' 平开门 | 'glass' 玻璃推拉门 */
function addGlazing(horiz, fixed, a, b, sill, head, yBase, group, kind){
  var len = b - a, hh = head - sill;
  if(len <= 0.06 || hh <= 0.06) return;
  var cx = horiz ? (a+b)/2 : fixed;
  var cz = horiz ? fixed : (a+b)/2;
  var cy = yBase + sill + hh/2;

  if(kind === 'door'){
    var leaf = new THREE.Mesh(
      horiz ? new THREE.BoxGeometry(len - 0.08, hh - 0.04, 0.08)
            : new THREE.BoxGeometry(0.08, hh - 0.04, len - 0.08), MAT.door);
    leaf.position.set(cx, cy, cz); leaf.castShadow = true; group.add(leaf);
  } else {
    var gMat = (kind === 'glass') ? MAT.glass : MAT.winGlass;
    var gp = new THREE.Mesh(
      horiz ? new THREE.BoxGeometry(len - 0.03, hh - 0.03, 0.05)
            : new THREE.BoxGeometry(0.05, hh - 0.03, len - 0.03), gMat);
    gp.position.set(cx, cy, cz); group.add(gp);
    // 中竖梃（推拉门只一道；窗再加一道横梃）
    var mull = new THREE.Mesh(
      horiz ? new THREE.BoxGeometry(0.06, hh, 0.12) : new THREE.BoxGeometry(0.12, hh, 0.06),
      MAT.winFrame);
    mull.position.set(cx, cy, cz); group.add(mull);
    if(kind !== 'glass'){
      var hr = new THREE.Mesh(
        horiz ? new THREE.BoxGeometry(len - 0.02, 0.06, 0.12)
              : new THREE.BoxGeometry(0.12, 0.06, len - 0.02), MAT.winFrame);
      hr.position.set(cx, cy, cz); group.add(hr);
    }
  }
  // 外框（四边）
  var ft = 0.09, fd = 0.13;
  function bar(gx, gy, gz, px, py, pz){
    var m = new THREE.Mesh(new THREE.BoxGeometry(gx, gy, gz), MAT.winFrame);
    m.position.set(px, py, pz); m.castShadow = true; group.add(m);
  }
  if(horiz){
    bar(len + ft*2, ft, fd, cx, yBase + sill, cz);
    bar(len + ft*2, ft, fd, cx, yBase + head, cz);
    bar(ft, hh, fd, a, cy, cz);
    bar(ft, hh, fd, b, cy, cz);
  } else {
    bar(fd, ft, len + ft*2, cx, yBase + sill, cz);
    bar(fd, ft, len + ft*2, cx, yBase + head, cz);
    bar(fd, hh, ft, cx, cy, a);
    bar(fd, hh, ft, cx, cy, b);
  }
}

function buildWalls(rooms, height, mat, t, yBase, group, openings, windows){
  var hL = {}, vL = {};
  function addH(z,x1,x2){ var k=z.toFixed(2); (hL[k]=hL[k]||[]).push([x1,x2]); }
  function addV(x,z1,z2){ var k=x.toFixed(2); (vL[k]=vL[k]||[]).push([z1,z2]); }
  rooms.forEach(function(r){
    addH(r.z, r.x, r.x+r.w);
    addH(r.z+r.d, r.x, r.x+r.w);
    addV(r.x, r.z, r.z+r.d);
    addV(r.x+r.w, r.z, r.z+r.d);
  });

  var wins = windows || [];
  /* 把一段墙按 window 分成：实心段 + 窗台段 + 窗楣段 + 玻璃 */
  function runSeg(axis, fixed, s){
    var horiz = (axis === 'H');
    var a = s[0], b = s[1];
    var cuts = [];
    wins.forEach(function(w){
      if(w.axis !== axis) return;
      if(Math.abs(w.at - fixed) > 0.03) return;
      var c0 = w.center - w.width/2, c1 = w.center + w.width/2;
      if(c1 <= a + 0.001 || c0 >= b - 0.001) return;
      cuts.push({
        a: Math.max(c0, a), b: Math.min(c1, b),
        sill: (w.sill != null ? w.sill : 0.95),
        head: (w.head != null ? w.head : 2.35),
        kind: w.door ? 'door' : (w.glass ? 'glass' : 'win')
      });
    });
    if(!cuts.length){ addWallSolid(horiz, fixed, a, b, 0, height, yBase, group, mat, t); return; }
    cuts.sort(function(p,q){ return p.a - q.a; });
    var cur = a;
    cuts.forEach(function(c){
      if(c.a > cur + 0.001) addWallSolid(horiz, fixed, cur, c.a, 0, height, yBase, group, mat, t);
      if(c.sill > 0.01) addWallSolid(horiz, fixed, c.a, c.b, 0, c.sill, yBase, group, mat, t);
      if(height - c.head > 0.01) addWallSolid(horiz, fixed, c.a, c.b, c.head, height, yBase, group, mat, t);
      addGlazing(horiz, fixed, c.a, c.b, c.sill, c.head, yBase, group, c.kind);
      cur = Math.max(cur, c.b);
    });
    if(cur < b - 0.001) addWallSolid(horiz, fixed, cur, b, 0, height, yBase, group, mat, t);
  }

  Object.keys(hL).forEach(function(k){
    var z = parseFloat(k);
    mergeIntervals(hL[k]).forEach(function(iv){
      carveSegment('H', z, iv, openings).forEach(function(s){ runSeg('H', z, s); });
    });
  });
  Object.keys(vL).forEach(function(k){
    var x = parseFloat(k);
    mergeIntervals(vL[k]).forEach(function(iv){
      carveSegment('V', x, iv, openings).forEach(function(s){ runSeg('V', x, s); });
    });
  });
}

/* 楼梯间出屋面：混凝土小间 + 半圆拱弧形金属顶 + 深色金属门
   （对应《四楼（楼顶）》实拍中的小间；沿 X 轴长向布置，与二/三层楼梯对位） */
function buildStairHead(grp, y0, sr){
  var g = new THREE.Group();
  grp.add(g);

  var t = 0.16, bodyH = 1.35;          /* 墙厚 / 小间墙高 */
  var x0 = sr.x, z0 = sr.z, w = sr.w, d = sr.d;
  var cx = x0 + w / 2, cz = z0 + d / 2;
  var doorW = 1.05, doorH = 1.20;      /* 门洞，开在 -Z 长边 */

  function wall(bw, bh, bd, px, py, pz, mat){
    var m = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), mat || MAT.wall);
    m.position.set(px, py, pz);
    m.castShadow = true; m.receiveShadow = true;
    g.add(m);
  }

  /* 两端墙（垂直 X 轴）*/
  wall(t, bodyH, d, x0 + t / 2,     y0 + bodyH / 2, cz);
  wall(t, bodyH, d, x0 + w - t / 2, y0 + bodyH / 2, cz);
  /* 后长墙（+Z）*/
  wall(w, bodyH, t, cx, y0 + bodyH / 2, z0 + d - t / 2);
  /* 前长墙（-Z）：中间留门洞 */
  var side = (w - doorW) / 2;
  wall(side, bodyH, t, x0 + side / 2,     y0 + bodyH / 2, z0 + t / 2);
  wall(side, bodyH, t, x0 + w - side / 2, y0 + bodyH / 2, z0 + t / 2);
  wall(doorW, bodyH - doorH, t, cx, y0 + doorH + (bodyH - doorH) / 2, z0 + t / 2);   /* 门上过梁 */

  /* 门框 + 深色金属门扇 */
  var frame = new THREE.Mesh(new THREE.BoxGeometry(doorW + 0.12, doorH + 0.06, 0.07), MAT.roofDoor);
  frame.position.set(cx, y0 + doorH / 2 + 0.02, z0 - 0.015);
  g.add(frame);
  var leaf = new THREE.Mesh(new THREE.BoxGeometry(doorW - 0.04, doorH - 0.04, 0.05), MAT.metal);
  leaf.position.set(cx, y0 + doorH / 2 + 0.02, z0 - 0.055);
  leaf.castShadow = true;
  g.add(leaf);

  /* 室内地面（可点击 → 楼梯间出屋面）*/
  var fslab = new THREE.Mesh(new THREE.BoxGeometry(w - 0.36, 0.05, d - 0.36),
    new THREE.MeshStandardMaterial({ color: TYPE.stair.color, roughness:.9 }));
  fslab.position.set(cx, y0 + 0.025, cz);
  fslab.userData = { floorId:'f4', roomKey:'f4-stair' };
  g.add(fslab); pickables.push(fslab);

  /* 半圆拱弧形金属屋面：略大于小间，形成出檐 */
  var R = d / 2 + 0.12, L = w + 0.5;
  var roof = new THREE.Mesh(archGeo(R, L, 22), MAT.metal);
  roof.rotation.y = Math.PI / 2;                 /* 轴向 Z → X */
  roof.position.set(cx, y0 + bodyH, cz);         /* 拱脚落在墙顶 */
  roof.castShadow = true; roof.receiveShadow = true;
  g.add(roof);

  return g;
}

/* 阳台：沿建筑外轮廓砌 0.95m 实心矮墙（回归白模，无栏杆立柱/压顶）；内侧由相邻房间墙体围合 */
function buildBalconyWalls(rooms, group, floor){
  var W = floor.footprint[0], D = floor.footprint[1];
  var h = 0.95, t = 0.16;
  rooms.forEach(function(r){
    var edges = [];
    if(r.z <= 0.05)                      edges.push(['H', r.z,         r.x,         r.x + r.w]);
    if(Math.abs(r.z + r.d - D) <= 0.05)  edges.push(['H', r.z + r.d,   r.x,         r.x + r.w]);
    if(r.x <= 0.05)                      edges.push(['V', r.x,         r.z,         r.z + r.d]);
    if(Math.abs(r.x + r.w - W) <= 0.05)  edges.push(['V', r.x + r.w,   r.z,         r.z + r.d]);
    edges.forEach(function(e){
      var horiz = (e[0] === 'H'), fixed = e[1], a = e[2], b = e[3];
      var len = b - a; if(len <= 0.05) return;
      addWallSolid(horiz, fixed, a, b, 0, h, 0, group, MAT.wall, t);
    });
  });
}

