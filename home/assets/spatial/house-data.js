// 户型与门洞数据快照，来源：../index.html。坐标及归整尺寸保持不变。
var FLOORS = [
  {
    id:'f1', name:'一层', tag:'1F', baseY:0, wallH:3.25, slabT:0.18, footprint:[10.6,10.9], frontInset:0.9, frontInsetX:5.3, dimNote:'入户（客厅）一侧前 0.9 m 为门廊',
    rooms:[
      { key:'f1-living', name:'客厅',   x:0.0, z:0.9, w:5.3, d:4.5, type:'living',  dim:'5.30 × 4.50 m',
        photos:['一楼/客厅/视角一.jpg','一楼/客厅/视角二.jpg'], src:'草图标注 5.28 × 4.3' },
      { key:'f1-ra',     name:'房间A',  x:5.3, z:0.0, w:5.3, d:3.3, type:'room',    dim:'5.30 × 3.30 m',
        photos:['一楼/房间A/视角一.jpg','一楼/房间A/视角二.jpg'], src:'草图：房间A 横跨右侧、位于楼梯上方；前墙前移至建筑前缘，与二/三层房间A 齐平' },
      { key:'f1-stair',  name:'楼梯',   x:5.3, z:3.3, w:5.3, d:2.1, type:'stair',   dim:'5.30 × 2.10 m',
        photos:['一楼/一楼-二楼-楼道/视角一.jpg','一楼/一楼-二楼-楼道/视角二.jpg','一楼/一楼-二楼-楼道/视角三.jpg','一楼/一楼-二楼-楼道/视角四.jpg'],
        src:'草图标注 2.13（横置，位于房间A 正下方；对应照片"楼道"）' },
      { key:'f1-dining', name:'餐厅',   x:0.0, z:5.4, w:7.6, d:2.9, type:'living',  dim:'7.60 × 2.90 m',
        photos:['一楼/餐厅/视角一.jpg','一楼/餐厅/视角二.jpg'], src:'草图标注 7.6 × 2.9' },
      { key:'f1-hall',   name:'过道',   x:7.6, z:5.4, w:3.0, d:0.9, type:'hall',    dim:'3.00 × 0.90 m',
        photos:[], src:'草图「0.9 × 2.45」横置为过道' },
      { key:'f1-bath',   name:'卫生间', x:7.6, z:6.3, w:3.0, d:2.0, type:'bath',    dim:'3.00 × 2.00 m',
        photos:['一楼/厕所/视角一.jpg','一楼/厕所/视角二.jpg'], src:'位于过道南侧（对应照片"厕所"）' },
      { key:'f1-rb',     name:'房间B',  x:0.0, z:8.3, w:5.5, d:2.6, type:'room',    dim:'5.50 × 2.60 m',
        photos:['一楼/房间B/视角一.jpg','一楼/房间B/视角二.jpg'], src:'草图标注 5.5 × 2.6' },
      { key:'f1-kitchen',name:'厨房',   x:5.5, z:8.3, w:5.1, d:2.6, type:'kitchen', dim:'5.10 × 2.60 m',
        photos:['一楼/厨房/视角一.jpg','一楼/厨房/视角二.jpg'], src:'草图标注 4.65 × 2.6' }
    ],
    openings:[
      { axis:'V', at:7.6,  center:5.85, width:0.9 }                            // 过道 ↔ 餐厅（按要求左边打通，无墙）
    ],
    windows:[
      /* 入户门：位于后退 0.9 m 的门廊内（二/三层阳台正下方）；外墙窗按反馈暂不开，留白墙 */
      { axis:'H', at:0.9,  center:4.35, width:1.1, sill:0.00, head:2.25, door:true },
      /* 室内门（按用户标注的红线位置补充，门高 2.10 m）｜axis H = 东西向墙(定 z)，V = 南北向墙(定 x) */
      { axis:'H', at:8.3,  center:4.20, width:0.90, sill:0.00, head:2.10, door:true },   // 餐厅 ↔ 房间B
      { axis:'H', at:8.3,  center:6.15, width:0.90, sill:0.00, head:2.10, door:true },   // 餐厅 ↔ 厨房
      { axis:'H', at:6.3,  center:8.60, width:0.80, sill:0.00, head:2.10, door:true },   // 卫生间 ↔ 过道
      { axis:'H', at:5.4,  center:6.10, width:0.90, sill:0.00, head:2.10, door:true },   // 餐厅 ↔ 楼梯
      { axis:'H', at:5.4,  center:4.35, width:1.00, sill:0.00, head:2.10, door:true },   // 餐厅 ↔ 客厅
      { axis:'V', at:5.3,  center:1.50, width:0.90, sill:0.00, head:2.10, door:true }    // 客厅 ↔ 房间A
    ]
  },
  {
    id:'f2', name:'二层', tag:'2F', baseY:3.25, wallH:3.20, slabT:0.18, footprint:[10.6,10.9],
    rooms:[
      { key:'f2-balc',   name:'阳台',   x:0.0,  z:0.0,  w:5.3, d:1.05, type:'balcony', dim:'5.30 × 1.05 m',
        photos:[], src:'草图标注 1.05 × 5.28' },
      { key:'f2-living', name:'客厅',   x:0.0,  z:1.05, w:5.3, d:4.3,  type:'living',  dim:'5.30 × 4.30 m',
        photos:['二楼/客厅/视角一.jpg','二楼/客厅/视角二.jpg','二楼/客厅/视角三.jpg','二楼/客厅/视角四.jpg'], src:'草图标注 5.28 × 4.3' },
      { key:'f2-ra',     name:'房间A',  x:5.3,  z:0.0,  w:5.3, d:3.25, type:'room',    dim:'5.30 × 3.25 m',
        photos:['二楼/房间A/视角一.jpg','二楼/房间A/视角二.jpg'], src:'草图：房间A 横跨右侧、位于楼梯上方' },
      { key:'f2-stair',  name:'楼梯',   x:5.3,  z:3.25, w:5.3, d:2.1,  type:'stair',   dim:'5.30 × 2.10 m',
        photos:['二楼/二楼楼道/视角一.jpg','二楼/二楼楼道/视角二.jpg','二楼/二楼-三楼-楼道/视角一.jpg','二楼/二楼-三楼-楼道/视角二.jpg'], src:'横置，位于房间A 正下方（对应照片"二楼楼道"）' },
      { key:'f2-rb',     name:'房间B',  x:0.0,  z:5.35, w:3.2, d:2.95, type:'room',    dim:'3.20 × 2.95 m',
        photos:['二楼/房间B/视角一.jpg','二楼/房间B/视角二.jpg'], src:'草图标注 3.2 × 2.95' },
      { key:'f2-dining', name:'餐厅',   x:3.2,  z:5.35, w:4.5, d:2.95, type:'living',  dim:'4.50 × 2.95 m',
        photos:['二楼/餐厅/视角一.jpg','二楼/餐厅/视角二.jpg','二楼/餐厅/视角三.jpg','二楼/餐厅/视角四.jpg'], src:'草图标注 4.5 × 2.9' },
      { key:'f2-hall',   name:'过道',   x:7.7,  z:5.35, w:2.18,d:0.9,  type:'hall',    dim:'2.18 × 0.90 m',
        photos:[], src:'草图「0.9 × 2.45」横置为过道' },
      { key:'f2-bath',   name:'卫生间', x:7.7,  z:6.25, w:2.18,d:2.05, type:'bath',    dim:'2.18 × 2.05 m',
        photos:['二楼/厕所/视角一.jpg','二楼/厕所/视角二.jpg'], src:'位于过道南侧（对应照片"厕所"）' },
      { key:'f2-sbalc',  name:'侧阳台', x:9.88, z:5.35, w:0.72,d:2.95, type:'balcony', dim:'0.72 × 2.95 m',
        photos:[], src:'草图标注 0.72 × 1.9（归一化补齐）' },
      { key:'f2-rc',     name:'房间C',  x:0.0,  z:8.3,  w:5.3, d:2.6,  type:'room',    dim:'5.30 × 2.60 m',
        photos:['二楼/房间C/视角一.jpg','二楼/房间C/视角二.jpg'], src:'草图标注 5.3 × 2.6' },
      { key:'f2-rd',     name:'房间D',  x:5.3,  z:8.3,  w:5.3, d:2.6,  type:'room',    dim:'5.30 × 2.60 m',
        photos:['二楼/房间D/视角一.jpg','二楼/房间D/视角二.jpg'], src:'草图标注 4.65 × 2.6（归整闭合）' }
    ],
    openings:[
      { axis:'V', at:7.7,  center:5.8,  width:0.9 }                             // 过道 ↔ 餐厅（按要求左边打通，无墙）
    ],
    windows:[
      /* 阳台玻璃推拉门：客厅 ↔ 前阳台（用户要求仅保留这一道） */
      { axis:'H', at:1.05, center:2.65, width:4.0, sill:0.05, head:2.40, glass:true },
      /* 室内门（按用户标注的红线位置补充，门高 2.10 m） */
      { axis:'H', at:8.3,  center:4.20, width:0.90, sill:0.00, head:2.10, door:true },   // 餐厅 ↔ 房间C
      { axis:'H', at:8.3,  center:6.10, width:0.90, sill:0.00, head:2.10, door:true },   // 餐厅 ↔ 房间D
      { axis:'H', at:6.25, center:8.70, width:0.80, sill:0.00, head:2.10, door:true },   // 卫生间 ↔ 过道
      { axis:'V', at:3.2,  center:5.90, width:0.90, sill:0.00, head:2.10, door:true },   // 房间B ↔ 餐厅
      { axis:'H', at:5.35, center:6.10, width:0.90, sill:0.00, head:2.10, door:true },   // 餐厅 ↔ 楼梯
      { axis:'H', at:5.35, center:4.25, width:1.00, sill:0.00, head:2.10, door:true },   // 餐厅 ↔ 客厅
      { axis:'V', at:5.3,  center:2.00, width:0.90, sill:0.00, head:2.10, door:true }    // 客厅 ↔ 房间A
    ]
  },
  {
    id:'f3', name:'三层', tag:'3F', baseY:6.45, wallH:3.12, slabT:0.18, footprint:[10.6,10.9],
    rooms:[
      { key:'f3-balc',   name:'阳台',   x:0.0,  z:0.0,  w:5.3, d:1.05, type:'balcony', dim:'5.30 × 1.05 m',
        photos:[], src:'同二层' },
      { key:'f3-living', name:'客厅',   x:0.0,  z:1.05, w:5.3, d:4.3,  type:'living',  dim:'5.30 × 4.30 m',
        photos:['三楼/客厅/视角一.jpg','三楼/客厅/视角二.jpg','三楼/客厅/视角三.jpg','三楼/客厅/视角四.jpg'], src:'同二层' },
      { key:'f3-ra',     name:'房间A',  x:5.3,  z:0.0,  w:5.3, d:3.25, type:'room',    dim:'5.30 × 3.25 m',
        photos:['三楼/房间A/视角一.jpg','三楼/房间A/视角二.jpg'], src:'同二层' },
      { key:'f3-stair',  name:'楼梯',   x:5.3,  z:3.25, w:5.3, d:2.1,  type:'stair',   dim:'5.30 × 2.10 m',
        photos:['三楼/三楼-四楼楼顶- 楼道/视角一.jpg','三楼/三楼-四楼楼顶- 楼道/视角二.jpg'], src:'横置，位于房间A 正下方（对应照片"三楼-四楼楼顶- 楼道"）' },
      { key:'f3-rb',     name:'房间B',  x:0.0,  z:5.35, w:3.2, d:2.95, type:'room',    dim:'3.20 × 2.95 m',
        photos:['三楼/房间B/视角一.jpg','三楼/房间B/视角二.jpg'], src:'同二层' },
      { key:'f3-dining', name:'餐厅',   x:3.2,  z:5.35, w:4.5, d:2.95, type:'living',  dim:'4.50 × 2.95 m',
        photos:['三楼/餐厅/视角一.jpg','三楼/餐厅/视角二.jpg','三楼/餐厅/视角三.jpg','三楼/餐厅/视角四.jpg'], src:'同二层' },
      { key:'f3-hall',   name:'过道',   x:7.7,  z:5.35, w:2.18,d:0.9,  type:'hall',    dim:'2.18 × 0.90 m',
        photos:[], src:'同二层' },
      { key:'f3-bath',   name:'卫生间', x:7.7,  z:6.25, w:2.18,d:2.05, type:'bath',    dim:'2.18 × 2.05 m',
        photos:['三楼/厕所/厕所一.jpg','三楼/厕所/厕所二.jpg'], src:'同二层' },
      { key:'f3-sbalc',  name:'侧阳台', x:9.88, z:5.35, w:0.72,d:2.95, type:'balcony', dim:'0.72 × 2.95 m',
        photos:[], src:'同二层' },
      { key:'f3-rc',     name:'房间C',  x:0.0,  z:8.3,  w:5.3, d:2.6,  type:'room',    dim:'5.30 × 2.60 m',
        photos:['三楼/房间C/视角一.jpg','三楼/房间C/视角二.jpg'], src:'同二层' },
      { key:'f3-rd',     name:'房间D',  x:5.3,  z:8.3,  w:5.3, d:2.6,  type:'room',    dim:'5.30 × 2.60 m',
        photos:['三楼/房间D/视角一.jpg','三楼/房间D/视角二.jpg'], src:'同二层' }
    ],
    openings:[
      { axis:'V', at:7.7,  center:5.8,  width:0.9 }                             // 过道 ↔ 餐厅（按要求左边打通，无墙）
    ],
    windows:[
      /* 阳台玻璃推拉门：客厅 ↔ 前阳台（用户要求仅保留这一道） */
      { axis:'H', at:1.05, center:2.65, width:4.0, sill:0.05, head:2.40, glass:true },
      /* 室内门（按用户标注的红线位置补充，门高 2.10 m） */
      { axis:'H', at:8.3,  center:4.20, width:0.90, sill:0.00, head:2.10, door:true },   // 餐厅 ↔ 房间C
      { axis:'H', at:8.3,  center:6.10, width:0.90, sill:0.00, head:2.10, door:true },   // 餐厅 ↔ 房间D
      { axis:'H', at:6.25, center:8.70, width:0.80, sill:0.00, head:2.10, door:true },   // 卫生间 ↔ 过道
      { axis:'V', at:3.2,  center:5.90, width:0.90, sill:0.00, head:2.10, door:true },   // 房间B ↔ 餐厅
      { axis:'H', at:5.35, center:6.10, width:0.90, sill:0.00, head:2.10, door:true },   // 餐厅 ↔ 楼梯
      { axis:'H', at:5.35, center:4.25, width:1.00, sill:0.00, head:2.10, door:true },   // 餐厅 ↔ 客厅
      { axis:'V', at:5.3,  center:2.00, width:0.90, sill:0.00, head:2.10, door:true }    // 客厅 ↔ 房间A
    ]
  },
  {
    id:'f4', name:'四层 · 楼顶', tag:'4F', baseY:9.57, wallH:1.1, slabT:0.18, roof:true, footprint:[10.6,10.9],
    rooms:[
      { key:'f4-terrace', name:'楼顶露台', x:0.0, z:0.0, w:10.6, d:10.9, type:'terrace', dim:'10.6 × 10.9 m',
        photos:['四楼（楼顶）/视角一.jpg','四楼（楼顶）/视角二.jpg','四楼（楼顶）/视角三.jpg','四楼（楼顶）/视角四.jpg'],
        src:'平整混凝土屋面 + 周边女儿墙（瓦灰压顶），对应实拍《四楼（楼顶）》' },
      { key:'f4-stair',   name:'楼梯间出屋面', x:5.5, z:3.5, w:3.0, d:1.6, type:'stair', dim:'3.00 × 1.60 m',
        photos:['三楼/三楼-四楼楼顶- 楼道/视角一.jpg','三楼/三楼-四楼楼顶- 楼道/视角二.jpg'],
        src:'混凝土小间 + 半圆拱弧形金属顶，与二/三层楼梯对位；对应实拍《四楼（楼顶）》中带拱顶的小间' }
    ]
  }
];

/* 外观实拍 */
var EXTERIOR = {
  key:'exterior', name:'房屋外观 · 四角周边', dim:'建筑外部四角实拍',
  photos:['四角周边/视角一.jpg','四角周边/视角二.jpg','四角周边/视角三.jpg','四角周边/视角四.jpg']
};

