import * as T from 'three';
import { B, solid, plant, leafy, water } from './items.js';
import { tiles, tileFor } from './art.js';
import { R, SIZE, HEIGHT, AREA, SEA, CHUNK, key, hash, noise, clamp } from './world.js';
import { atmosphere } from './sky.js';

const offsets=[1,-1,AREA,-AREA,SIZE,-SIZE];
// Corners are wound counterclockwise from outside. The last three values
// on each corner are the two edge neighbours and the diagonal for ambient occlusion.
const faces=[
  [[1,0,1],[1,0,0],[1,1,0],[1,1,1]], [[0,0,0],[0,0,1],[0,1,1],[0,1,0]],
  [[0,1,1],[1,1,1],[1,1,0],[0,1,0]], [[0,0,0],[1,0,0],[1,0,1],[0,0,1]],
  [[0,0,1],[1,0,1],[1,1,1],[0,1,1]], [[1,0,0],[0,0,0],[0,1,0],[1,1,0]]
];
for(let f=0;f<6;f++)for(const c of faces[f]){
  const axes=[0,1,2].filter(i=>i!==Math.floor(f/2));
  const [a,b]=axes.map(i=>(2*c[i]-1)*offsets[i*2]);c.push(a,b,a+b);
}
const shade=[.77,.99,1.07,.56,.89,.72];
const opaque=Array.from({length:41},(_,i)=>solid(i)&&i!==B.GLASS?1:0);
const uv=[[0,0],[1,0],[1,1],[0,1]];
const atlas=()=>{
  const bytes=new Uint8Array(16*16*4*tiles.length);
  tiles.forEach((tile,i)=>{
    const data=tile.getContext('2d').getImageData(0,0,16,16).data;
    for(let y=0;y<16;y++)bytes.set(data.subarray(y*64,(y+1)*64),i*1024+(15-y)*64);
  });
  const tex=new T.DataArrayTexture(bytes,16,16,tiles.length);
  tex.magFilter=T.NearestFilter;tex.minFilter=T.NearestMipmapLinearFilter;tex.generateMipmaps=true;tex.needsUpdate=true;return tex;
};

const vertex=`
  uniform float time;
  uniform vec3 lamps[6];
  attribute vec3 tile;
  attribute vec3 shade;
  varying vec3 vTile,vPos,vShade;
  varying float vLight;
  void main(){
    vec3 p=position;
    if(tile.z>=16.0&&tile.z<=20.0)p.x+=tile.y*.055*sin(time*2.2+p.x*.73+p.z*.46);
    vTile=tile;vPos=p;vShade=shade;
    float light=0.0;
    if(distance(cameraPosition,p)<34.){
      for(int i=0;i<6;i++){
        vec3 a=p-lamps[i];light=max(light,1.0-dot(a,a)/38.);
      }
    }
    vLight=light*light;
    gl_Position=projectionMatrix*viewMatrix*vec4(p,1.0);
  }`;
const fragment=`
  uniform highp sampler2DArray atlas;
  uniform float time;
  varying vec3 vTile,vPos,vShade;
  varying float vLight;
  ${atmosphere}
  void main(){
    float id=vTile.z;
    vec3 uv=vTile;
    vec4 tex=texture(atlas,uv);
    if(tex.a<.47 && id!=13.) discard;
    vec3 lit=tex.rgb*vShade*sunlight;
    lit+=tex.rgb*vec3(1.05,.73,.38)*vLight*(1.1-day*.74);
    if(id==22.||id==26.||id==35.)lit=mix(lit,tex.rgb*1.17,.85);
    if(id==21.&&tex.g>tex.r*1.4)lit+=tex.rgb*(1.-day)*.83;
    if(id==28.){
      float h=fract(floor((vPos.x+vPos.z)*7.)*17.48);
      float a=fract(vPos.y*.2+time*(.62+h*.14)+h);
      lit=mix(vec3(.18,.72,.93),vec3(.78,.99,1.),.21+.29*h+step(.92,a)*.42)*sunlight;
    }
    gl_FragColor=vec4(haze(lit,vPos),id==13.?tex.a:1.);
  }`;
export const LEVEL=SEA+.82;
const waveVertex=`varying vec3 vPos,vShade;
  attribute vec3 shade;
  void main(){vPos=position;vShade=shade;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`;
const waveFragment=`
  uniform float time;
  varying vec3 vPos,vShade;
  ${atmosphere}
  float hash(vec2 p){return fract(sin(dot(p,vec2(41.31,289.1)))*43758.5453);}
  void main(){
    vec2 p=vPos.xz;
    vec2 cell=floor(p*vec2(2.0,9.0));
    float r=hash(cell);
    float wave=sin(p.y*4.+time*.67+sin(p.x*1.48-time*.5));
    float glitter=sin(time*2.1+r*110.);
    float sky=pow(1.-abs(normalize(cameraPosition-vPos).y),3.);
    vec3 deep=vec3(.025,.54,.8), shallow=vec3(.21,.88,.84);
    vec3 c=mix(shallow,deep,vShade.x*.9)*(.85+.16*vShade.y);
    c=mix(c,vec3(.56,.89,.99),sky*.53);
    float foam=1.-smoothstep(.02,.16,vShade.z+wave*.02);
    c+=vec3(.58,.78,.91)*(.042*(wave+r)+.05*glitter+step(.93,r)*max(0.,glitter)*.52+foam*.55);
    gl_FragColor=vec4(haze(c*sunlight,vPos),.56+.30*vShade.x+sky*.11);
  }`;

class MeshData {
  constructor(){this.pos=[];this.uv=[];this.shade=[];this.indices=[];}
  quad(back=false,flip=false){
    const i=this.pos.length/3-4;
    if(flip)this.indices.push(i,i+1,i+3,i+1,i+2,i+3);
    else this.indices.push(i,i+1,i+2,i,i+2,i+3);
    if(back)this.indices.push(i+2,i+1,i,i+3,i+2,i);
  }
  mesh(material){
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(this.pos,3));
    if(this.uv.length)g.setAttribute('tile',new T.Float32BufferAttribute(this.uv,3));
    g.setAttribute('shade',new T.Float32BufferAttribute(this.shade,3));g.setIndex(this.indices);
    g.computeBoundingSphere();return new T.Mesh(g,material);
  }
}

export class Terrain {
  constructor(scene,world,uniforms){
    this.scene=scene;this.world=world;this.chunks=new Map();this.uniforms=uniforms;
    uniforms.atlas={value:atlas()};uniforms.lamps={value:Array.from({length:6},()=>new T.Vector3())};
    this.material=new T.ShaderMaterial({vertexShader:vertex,fragmentShader:fragment,uniforms});
    this.clear=new T.ShaderMaterial({vertexShader:vertex,fragmentShader:fragment,uniforms,transparent:true,depthWrite:false});
    this.water=new T.ShaderMaterial({vertexShader:waveVertex,fragmentShader:waveFragment,uniforms,transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true});
    this.sun=new Uint8Array(world.data.length);this.sun.fill(255);
    this.bake(-R,R-1,-R,R-1);
    for(let x=-R/CHUNK;x<R/CHUNK;x++)for(let z=-R/CHUNK;z<R/CHUNK;z++)this.build(x,z);
  }
  bake(x0,x1,z0,z1){
    const {data}=this.world,light=this.sun;
    for(let y=HEIGHT-2;y>=0;y--)for(let z=z0;z<=z1;z++)for(let x=x0;x<=x1;x++){
      const i=key(x,y,z), above=i+AREA;
      if(opaque[data[i]]){light[i]=0;continue;}
      light[i]=Math.min(255,light[above-1]*.54+light[above-1+SIZE]*.28+light[above]*.18+1.7);
      if(x===-R||z===R-1)light[i]=255;
    }
  }
  sync(camera){
    const {world}=this;
    if(world.dirty.size){
      const todo=[...world.dirty].map(s=>s.split(',').map(Number));
      for(const [x,z] of todo)this.bake(x*CHUNK,(x+1)*CHUNK-1,z*CHUNK,(z+1)*CHUNK-1);
      for(const [x,z] of todo)this.build(x,z);
      world.dirty.clear();
    }
    const lamps=[];
    for(const i of world.lights){
      const x=i%SIZE-R+.5,y=Math.floor(i/AREA)+.5,z=Math.floor(i%AREA/SIZE)-R+.5;
      const d=(camera.x-x)**2+(camera.y-y)**2+(camera.z-z)**2;
      if(d<1500)lamps.push({d,x,y,z});
    }
    lamps.sort((a,b)=>a.d-b.d);
    this.uniforms.lamps.value.forEach((v,i)=>{const l=lamps[i];if(l)v.set(l.x,l.y,l.z);else v.set(0,-200,0);});
  }
  build(cx,cz){
    const {world}=this,{data}=world, light=this.sun;
    const prev=this.chunks.get(`${cx},${cz}`);
    if(prev)for(const obj of prev){this.scene.remove(obj);obj.geometry.dispose();}
    const land=new MeshData(), glass=new MeshData(), lake=new MeshData();
    const corners=[0,0,0,0];
    for(let z=cz*CHUNK;z<(cz+1)*CHUNK;z++)for(let x=cx*CHUNK;x<(cx+1)*CHUNK;x++){
      const idx=key(x,0,z),top=world.top[idx];
      const veg=.9+noise(x*.14,z*.14,5)*.16+hash(x,z,9)*.067;
      for(let y=0,i=idx;y<=top;y++,i+=AREA){
        const id=data[i]; if(!id)continue;
        if(id===B.WATER){
          if(water(data[i+AREA]))continue;
          const depth=clamp((y-world.heights[idx]+.5)/5,0,1);
          for(const [dx,dy,dz]of faces[2]){
            const a=dx?1:-1,b=dz?SIZE:-SIZE;
            const edge=[a,b,a+b].some(t=>opaque[data[i+t]]);
            lake.pos.push(x+dx,y+.82,z+dz);lake.shade.push(depth,light[i]/255,edge?0:1);
          }
          lake.quad();continue;
        }
        if(plant(id)||id===B.TORCH){
          const s=id===B.TORCH?1:(id===B.GRASS?.53:.76)+hash(x,z,50)*.37;
          const a=id===B.TORCH?0:hash(x,z,11)*.36-.18,b=id===B.TORCH?0:hash(x,z,12)*.36-.18;
          const l=(.68+.39*light[i]/255)*veg;
          for(let k=0;k<2;k++){
            for(let j=0;j<4;j++){
              const u=uv[j][0],v=uv[j][1],t=(u-.5)*s;
              land.pos.push(x+.5+a+t,y+v*s-.03,z+.5+b+(k?t:-t));land.uv.push(u,v,id);
              const f=l*(v?1.12:.84);land.shade.push(f,f,f);
            }
            land.quad(true);
          }
          continue;
        }
        const mesh=id===B.GLASS?glass:land;
        const variation=(id===B.TURF||leafy(id))?veg:.956+hash(x,z,y)*.088;
        const ambient=.32+.68*clamp((y-world.heights[idx]+7)/6,0,1);
        for(let f=0;f<6;f++){
          const h=i+offsets[f],nb=data[h];
          if(opaque[nb]||nb===id||(!y&&f===3))continue;
          const tile=tileFor(id,f),base=variation*shade[f];
          for(let j=0;j<4;j++){
            const c=faces[f][j],a=h+c[3],b=h+c[4],d=h+c[5];
            const e1=opaque[data[a]]||0,e2=opaque[data[b]]||0;
            const ao=e1&&e2?.57:1-(e1+e2+(opaque[data[d]]||0))*.126;
            const sun=((light[h]||0)*3+(light[a]||0)+(light[b]||0)+(light[d]||0))/1530;
            const lum=base*ao*(.71*ambient+.32*sun);
            corners[j]=lum;
            mesh.pos.push(x+c[0],y+c[1],z+c[2]);mesh.uv.push(...uv[j],tile);
            mesh.shade.push(lum*(.9+.14*sun),lum*(.97+.04*sun),lum*(1.19-.21*sun));
          }
          mesh.quad(false,corners[0]+corners[2]<corners[1]+corners[3]);
        }
      }
    }
    const chunks=[];
    for(const [g,mat]of [[land,this.material],[lake,this.water],[glass,this.clear]])if(g.pos.length){
      const mesh=g.mesh(mat);chunks.push(mesh);this.scene.add(mesh);
    }
    this.chunks.set(`${cx},${cz}`,chunks);
  }
}
