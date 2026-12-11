// PS 2021 自带光照效果预设（Presets/Lighting Effects/*.ple），由 ple_to_js.py 生成
const LE_PRESETS = [
{
"name": "两点钟方向点光",
"en": "2 O'clock Spotlight",
"lights": [
{
"type": "spot",
"name": "聚光灯 1",
"on": true,
"color": "#fcf9e9",
"intensity": 17.7812,
"hotspot": 91.0,
"x": 0.98986,
"y": 0.0927,
"z": 0.46272,
"tx": 0.80854,
"ty": 0.24346
}
],
"colorize": "#fffec7",
"exposure": 0,
"gloss": -67,
"metallic": -58,
"ambience": 20,
"texture": "none",
"height": 1.0
},
{
"name": "蓝色全光源",
"en": "Blue Omni",
"lights": [
{
"type": "point",
"name": "点光 1",
"on": true,
"color": "#0171fc",
"intensity": 85.7813,
"hotspot": 0,
"x": 0.51361,
"y": 0.5,
"z": 0.20816
}
],
"colorize": "#ffffff",
"exposure": 46,
"gloss": 71,
"metallic": 35,
"ambience": -37,
"texture": "none",
"height": 1.0
},
{
"name": "圆形光",
"en": "Circle Of Light",
"lights": [
{
"type": "spot",
"name": "聚光灯 1",
"on": true,
"color": "#fbfdd2",
"intensity": 100.7812,
"hotspot": 8.0,
"x": 0.4092,
"y": 0.7034,
"z": 0.08352,
"tx": 0.37238,
"ty": 0.67045
},
{
"type": "spot",
"name": "聚光灯 2",
"on": true,
"color": "#0000fe",
"intensity": 100.7812,
"hotspot": 25.0,
"x": 0.72986,
"y": 0.57626,
"z": 0.08557,
"tx": 0.69344,
"ty": 0.61268
},
{
"type": "spot",
"name": "聚光灯 3",
"on": true,
"color": "#f4fc03",
"intensity": 88.7812,
"hotspot": 3.0,
"x": 0.19203,
"y": 0.40205,
"z": 0.07302,
"tx": 0.2293,
"ty": 0.37187
},
{
"type": "spot",
"name": "聚光灯 4",
"on": true,
"color": "#fe0202",
"intensity": 50.7812,
"hotspot": -0.0,
"x": 0.5947,
"y": 0.24109,
"z": 0.11179,
"tx": 0.64304,
"ty": 0.27735
}
],
"colorize": "#ffffff",
"exposure": 0,
"gloss": 0,
"metallic": -100,
"ambience": 6,
"texture": "none",
"height": 1.0
},
{
"name": "向下交叉光",
"en": "Crossing Down",
"lights": [
{
"type": "spot",
"name": "聚光灯 1",
"on": true,
"color": "#ffffff",
"intensity": 35.7813,
"hotspot": 100.0,
"x": -0.09977,
"y": -0.23016,
"z": 0.28165,
"tx": 0.03349,
"ty": -0.06793
},
{
"type": "spot",
"name": "聚光灯 2",
"on": true,
"color": "#ffffff",
"intensity": 35.7813,
"hotspot": 100.0,
"x": 0.91544,
"y": -0.27539,
"z": 0.27619,
"tx": 0.81103,
"ty": -0.09662
}
],
"colorize": "#ffffff",
"exposure": 0,
"gloss": -79,
"metallic": 100,
"ambience": 11,
"texture": "a",
"height": 2.0
},
{
"name": "交叉光",
"en": "Crossing",
"lights": [
{
"type": "spot",
"name": "聚光灯 1",
"on": true,
"color": "#ffffff",
"intensity": 35.7813,
"hotspot": 69.0,
"x": 1.10033,
"y": 1.23737,
"z": 0.28016,
"tx": 0.96805,
"ty": 1.07489
},
{
"type": "spot",
"name": "聚光灯 2",
"on": true,
"color": "#ffffff",
"intensity": 35.7813,
"hotspot": 69.0,
"x": 0.01652,
"y": 1.30989,
"z": 0.27522,
"tx": 0.12184,
"ty": 1.13198
}
],
"colorize": "#000000",
"exposure": 0,
"gloss": 1400,
"metallic": 100,
"ambience": 100,
"texture": "none",
"height": 1.0
},
{
"name": "默认",
"en": "Default",
"lights": [
{
"type": "spot",
"name": "聚光灯 1",
"on": true,
"color": "#ffffff",
"intensity": 25.0,
"hotspot": 43.714,
"x": 0.74206,
"y": 0.25794,
"z": 0.08839,
"tx": 0.69365,
"ty": 0.30635
}
],
"colorize": "#ffffff",
"exposure": 0,
"gloss": 0,
"metallic": 0,
"ambience": 0,
"texture": "none",
"height": 0.0
},
{
"name": "五处下射光",
"en": "Five Lights Down",
"lights": [
{
"type": "spot",
"name": "聚光灯 1",
"on": true,
"color": "#ffffff",
"intensity": 100.7812,
"hotspot": 60.0,
"x": 0.11905,
"y": 0.11302,
"z": 0.0326,
"tx": 0.11905,
"ty": 0.14411
},
{
"type": "spot",
"name": "聚光灯 2",
"on": true,
"color": "#ffffff",
"intensity": 100.7812,
"hotspot": 60.0,
"x": 0.30272,
"y": 0.11304,
"z": 0.03293,
"tx": 0.30272,
"ty": 0.14441
},
{
"type": "spot",
"name": "聚光灯 3",
"on": true,
"color": "#ffffff",
"intensity": 100.7812,
"hotspot": 60.0,
"x": 0.4932,
"y": 0.10637,
"z": 0.03563,
"tx": 0.4932,
"ty": 0.14019
},
{
"type": "spot",
"name": "聚光灯 4",
"on": true,
"color": "#ffffff",
"intensity": 100.7812,
"hotspot": 60.0,
"x": 0.68367,
"y": 0.10619,
"z": 0.03228,
"tx": 0.68367,
"ty": 0.137
},
{
"type": "spot",
"name": "聚光灯 5",
"on": true,
"color": "#ffffff",
"intensity": 100.7812,
"hotspot": 60.0,
"x": 0.87415,
"y": 0.09944,
"z": 0.03293,
"tx": 0.87415,
"ty": 0.13081
}
],
"colorize": "#ffffff",
"exposure": 0,
"gloss": 0,
"metallic": 0,
"ambience": 10,
"texture": "none",
"height": 1.0
},
{
"name": "五处上射光",
"en": "Five Lights Up",
"lights": [
{
"type": "spot",
"name": "聚光灯 1",
"on": true,
"color": "#ffffff",
"intensity": 100.7812,
"hotspot": 60.0,
"x": 0.12585,
"y": 0.87348,
"z": 0.03106,
"tx": 0.12585,
"ty": 0.84373
},
{
"type": "spot",
"name": "聚光灯 2",
"on": true,
"color": "#ffffff",
"intensity": 100.7812,
"hotspot": 60.0,
"x": 0.30272,
"y": 0.87348,
"z": 0.03106,
"tx": 0.30272,
"ty": 0.84373
},
{
"type": "spot",
"name": "聚光灯 3",
"on": true,
"color": "#ffffff",
"intensity": 100.7812,
"hotspot": 60.0,
"x": 0.5068,
"y": 0.87335,
"z": 0.03395,
"tx": 0.50649,
"ty": 0.84097
},
{
"type": "spot",
"name": "聚光灯 4",
"on": true,
"color": "#ffffff",
"intensity": 100.7812,
"hotspot": 60.0,
"x": 0.69048,
"y": 0.8735,
"z": 0.03077,
"tx": 0.69048,
"ty": 0.844
},
{
"type": "spot",
"name": "聚光灯 5",
"on": true,
"color": "#ffffff",
"intensity": 100.7812,
"hotspot": 60.0,
"x": 0.88095,
"y": 0.8735,
"z": 0.03077,
"tx": 0.88095,
"ty": 0.844
}
],
"colorize": "#ffffff",
"exposure": 50,
"gloss": 0,
"metallic": 0,
"ambience": 10,
"texture": "none",
"height": 1.0
},
{
"name": "手电筒",
"en": "Flashlight",
"lights": [
{
"type": "point",
"name": "点光 1",
"on": true,
"color": "#fcf9e9",
"intensity": 46.7813,
"hotspot": 0,
"x": 0.53401,
"y": 0.53401,
"z": 0.11783
}
],
"colorize": "#fffec7",
"exposure": 0,
"gloss": -100,
"metallic": -100,
"ambience": -23,
"texture": "none",
"height": 1.0
},
{
"name": "喷涌光",
"en": "Flood Light",
"lights": [
{
"type": "spot",
"name": "聚光灯 1",
"on": true,
"color": "#fffefd",
"intensity": 35.7813,
"hotspot": 69.0,
"x": 0.4932,
"y": 0.17229,
"z": 0.28809,
"tx": 0.4932,
"ty": 0.361
}
],
"colorize": "#ffffff",
"exposure": 0,
"gloss": 0,
"metallic": 69,
"ambience": 8,
"texture": "none",
"height": 1.0
},
{
"name": "平行光",
"en": "Parallel Directional",
"lights": [
{
"type": "infinite",
"name": "无限光 1",
"on": true,
"color": "#0220fb",
"intensity": 98.7813,
"hotspot": 0,
"dx": 0.5031,
"dy": -0.82238,
"dz": -0.26566
},
{
"type": "infinite",
"name": "无限光 2",
"on": true,
"color": "#ffffff",
"intensity": 50.7812,
"hotspot": 0,
"dx": 0.42257,
"dy": -0.73679,
"dz": -0.52781
}
],
"colorize": "#000000",
"exposure": -30,
"gloss": 0,
"metallic": 75,
"ambience": 15,
"texture": "none",
"height": 1.0
},
{
"name": "RGB 光",
"en": "RGB Lights",
"lights": [
{
"type": "spot",
"name": "聚光灯 1",
"on": true,
"color": "#fd0101",
"intensity": 60.7813,
"hotspot": 96.0,
"x": 0.52763,
"y": 0.15865,
"z": 0.10793,
"tx": 0.52927,
"ty": 0.23396
},
{
"type": "spot",
"name": "聚光灯 2",
"on": true,
"color": "#07a220",
"intensity": 60.7813,
"hotspot": 96.0,
"x": 0.88349,
"y": 0.80328,
"z": 0.10058,
"tx": 0.82699,
"ty": 0.75402
},
{
"type": "spot",
"name": "聚光灯 3",
"on": true,
"color": "#021de9",
"intensity": 60.7813,
"hotspot": 96.0,
"x": 0.18406,
"y": 0.80397,
"z": 0.0972,
"tx": 0.23973,
"ty": 0.75686
}
],
"colorize": "#000000",
"exposure": 0,
"gloss": 0,
"metallic": 0,
"ambience": 0,
"texture": "none",
"height": 1.0
},
{
"name": "柔化直接光",
"en": "Soft Direct Lights",
"lights": [
{
"type": "infinite",
"name": "无限光 1",
"on": true,
"color": "#0220fb",
"intensity": 67.7812,
"hotspot": 0,
"dx": 0.29829,
"dy": -0.54134,
"dz": -0.78612
},
{
"type": "infinite",
"name": "无限光 2",
"on": true,
"color": "#ffffff",
"intensity": 20.7813,
"hotspot": 0,
"dx": -0.28853,
"dy": 0.69914,
"dz": -0.65418
}
],
"colorize": "#ffffff",
"exposure": 0,
"gloss": -1,
"metallic": 0,
"ambience": 0,
"texture": "none",
"height": 0.0
},
{
"name": "柔化全光源",
"en": "Soft Omni",
"lights": [
{
"type": "point",
"name": "点光 1",
"on": true,
"color": "#ffffff",
"intensity": 50.7812,
"hotspot": 0,
"x": 0.4932,
"y": 0.23469,
"z": 0.3142
}
],
"colorize": "#ffffff",
"exposure": -8,
"gloss": -41,
"metallic": -36,
"ambience": -44,
"texture": "none",
"height": 1.0
},
{
"name": "柔化点光",
"en": "Soft Spotlight",
"lights": [
{
"type": "spot",
"name": "聚光灯 1",
"on": true,
"color": "#fffefd",
"intensity": 98.7813,
"hotspot": 100.0,
"x": 0.99833,
"y": 0.81578,
"z": 0.12038,
"tx": 0.91298,
"ty": 0.74932
}
],
"colorize": "#ffffff",
"exposure": -30,
"gloss": 0,
"metallic": 75,
"ambience": 15,
"texture": "none",
"height": 1.0
},
{
"name": "三处下射光",
"en": "Three Down",
"lights": [
{
"type": "spot",
"name": "聚光灯 1",
"on": true,
"color": "#ffffff",
"intensity": 35.7813,
"hotspot": 96.0,
"x": 0.25444,
"y": -0.08064,
"z": 0.07235,
"tx": 0.24488,
"ty": -0.01738
},
{
"type": "spot",
"name": "聚光灯 2",
"on": true,
"color": "#ffffff",
"intensity": 35.7813,
"hotspot": 96.0,
"x": 0.54696,
"y": -0.08064,
"z": 0.07235,
"tx": 0.53739,
"ty": -0.01738
},
{
"type": "spot",
"name": "聚光灯 3",
"on": true,
"color": "#ffffff",
"intensity": 35.7813,
"hotspot": 96.0,
"x": 0.89389,
"y": -0.08064,
"z": 0.07235,
"tx": 0.88433,
"ty": -0.01738
}
],
"colorize": "#ffffff",
"exposure": 0,
"gloss": 0,
"metallic": -100,
"ambience": 6,
"texture": "none",
"height": 1.0
},
{
"name": "三处点光",
"en": "Triple Spotlight",
"lights": [
{
"type": "spot",
"name": "聚光灯 1",
"on": true,
"color": "#fff9da",
"intensity": 35.7813,
"hotspot": 100.0,
"x": 0.11266,
"y": -0.02323,
"z": 0.03265,
"tx": 0.13077,
"ty": 0.00224
},
{
"type": "spot",
"name": "聚光灯 2",
"on": true,
"color": "#fff9da",
"intensity": 35.7813,
"hotspot": 100.0,
"x": 0.89394,
"y": -0.02979,
"z": 0.03988,
"tx": 0.87127,
"ty": 0.00055
},
{
"type": "spot",
"name": "聚光灯 3",
"on": true,
"color": "#fff9da",
"intensity": 35.7813,
"hotspot": 100.0,
"x": 0.50678,
"y": -0.03646,
"z": 0.03598,
"tx": 0.5061,
"ty": -0.00235
}
],
"colorize": "#ffffff",
"exposure": 65,
"gloss": 0,
"metallic": 69,
"ambience": 13,
"texture": "none",
"height": 1.0
}
];
