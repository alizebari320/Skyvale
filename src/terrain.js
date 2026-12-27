import * as T from 'three';
import { B, solid, plant, leafy, water } from './items.js';
import { tiles, tileFor } from './art.js';
import { R, SIZE, HEIGHT, AREA, SEA, CHUNK, key, hash, noise, clamp } from './world.js';
import { atmosphere } from './sky.js';
import { MeshWriter, PLANT, BOTH, WATER } from './chunk-mesh.js';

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
const shade=[.78,.98,1.07,.57,.91,.73];
const opaque=Uint8Array.from(tiles,(_,i)=>solid(i)&&i!==B.GLASS?1:0);
const cornerUV=[0,1,3,2];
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
  uniform float time,shadows;
  uniform int lampCount;
  uniform vec3 lamps[6];
  attribute vec4 surface;
  varying vec3 vTile,vPos,vShade,vFog;
  ${atmosphere}
  void main(){
    vec3 p=position/256.;
    float id=floor(surface.x*.25);
    vTile=vec3(mod(surface.x,2.),mod(floor(surface.x*.5),2.),id);
    vec3 delta=p-cameraPosition;
    float d2=dot(delta,delta);
    if(id>=16.&&id<=20.&&vTile.y>.5){
      float gust=sin(time*2.2+p.x*.73+p.z*.46)+.4*sin(time*1.1+p.z*.26);
      p.xz+=vec2(.065,.029)*gust;
      p.y-=smoothstep(56.*56.,70.*70.,d2)*1.25;
    }
    vPos=p;
    float sky=surface.w/255.;
    vec3 tint=mix(vec3(.88,.96,1.16),vec3(1.035,1.01,.98),sky);
    vec3 shade=mix(vec3(surface.y),surface.z*tint,shadows)/170.;
    float light=0.0;
    if(d2<36.*36.){
      for(int i=0;i<6;i++){
        if(i>=lampCount)break;
        vec3 a=p-lamps[i];light=max(light,1.-dot(a,a)/38.);
      }
    }
    light*=light*(1.-smoothstep(30.*30.,36.*36.,d2));
    vec3 lit=shade*sunlight+vec3(1.16,.77,.4)*light*(1.13-day*.66);
    if(id==22.||id==26.||id==35.){
      float glow=id==26.?1.18+.12*sin(time*2.4):1.17+.04*sin(time*6.);
      lit=mix(lit,vec3(glow),.88);
    }
    vec4 fog=fogAt(p);
    vFog=fog.rgb*fog.a;
    vShade=lit*mix(vec3(1.),vec3(.43,.86,1.),underwater)*(1.-fog.a);
    gl_Position=projectionMatrix*viewMatrix*vec4(p,1.0);
  }`;
const fragment=`
  uniform highp sampler2DArray atlas;
  uniform float time,day;
  varying vec3 vTile,vPos,vShade,vFog;
  void main(){
    vec4 tex=texture(atlas,vTile);
    #ifdef CUTOUT
    if(tex.a<.47)discard;
    #endif
    #if !defined(CUTOUT) && !defined(GLASS)
    float id=floor(vTile.z+.5);
    if(id==21.&&tex.g>tex.r*1.4)tex.rgb*=1.+(1.-day)*1.8;
    if(id==28.){
      float h=fract(floor((vPos.x+vPos.z)*7.)*17.48);
      float a=fract(vPos.y*.2+time*(.62+h*.14)+h);
      float spray=1.-smoothstep(12.9,14.5,vPos.y);
      tex.rgb=mix(vec3(.13,.66,.91),vec3(.85,1.,1.),.18+.34*h+step(.89,a)*.31+spray*.34)*1.15;
    }
    #endif
    gl_FragColor=vec4(tex.rgb*vShade+vFog,tex.a);
  }`;
export const LEVEL=SEA+.82;
const waveVertex=`varying vec3 vPos,vShade;
  attribute vec4 surface;
  uniform float time,shadows;
  void main(){
    vShade=surface.yzw/255.;vShade.y=mix(1.,vShade.y,shadows);
    vPos=(modelMatrix*vec4(position,1.)).xyz;
    vPos.y+=vShade.z*(.033*sin(vPos.x*1.1+vPos.z*.78+time*1.8)+.018*sin(vPos.z*1.82-time*1.45));
    gl_Position=projectionMatrix*viewMatrix*vec4(vPos,1.);
  }`;
const waveFragment=`
  uniform float time;
  uniform vec3 sunDir;
  varying vec3 vPos,vShade;
  ${atmosphere}
  float hash(vec2 p){return fract(sin(dot(p,vec2(41.31,289.1)))*43758.5453);}
  void main(){
    vec2 p=vPos.xz;
    vec2 cell=floor(p*vec2(2.0,9.0));
    float r=hash(cell);
    float wave=sin(p.y*4.+time*.67+sin(p.x*1.48-time*.5));
    float glitter=sin(time*2.1+r*110.);
    vec3 eye=normalize(cameraPosition-vPos);
    float sky=pow(max(0.,1.-abs(eye.y)),3.);
    vec3 deep=vec3(.025,.45,.76),shallow=vec3(.15,.87,.83);
    vec3 c=mix(shallow,deep,vShade.x)*(.78+.22*vShade.y)*sunlight;
    c=mix(c,horizon,sky*.52);
    vec3 normal=normalize(vec3(.056*(r-.5),1.,.054*wave));
    vec3 source=sunDir*(day<.3?-1.:1.);
    float glint=pow(max(0.,dot(reflect(-eye,normal),source)),96.);
    float foam=1.-smoothstep(.025,.19,vShade.z+.045*wave+.04*r);
    c+=sunlight*vec3(.72,.9,1.)*(.034*(wave+r)+.038*glitter+step(.93,r)*max(0.,glitter)*.41+foam*.52+glint*.87);
    gl_FragColor=vec4(haze(c,vPos),min(.98,.52+.32*vShade.x+sky*.13+foam*.19));
  }`;

const width=SIZE/CHUNK;
const frame=()=>new Promise(resolve=>document.hidden?setTimeout(resolve,0):requestAnimationFrame(resolve));

export class Terrain {
  constructor(scene,world,uniforms){
    this.scene=scene;this.world=world;this.chunks=new Map();this.uniforms=uniforms;
    uniforms.atlas={value:atlas()};uniforms.lamps={value:Array.from({length:6},()=>new T.Vector3())};
    uniforms.lampCount={value:0};this.lampDistances=new Float64Array(6);
    this.lastCamera=new T.Vector3(Infinity,Infinity,Infinity);
    const options={vertexShader:vertex,fragmentShader:fragment,uniforms};
    this.material=new T.ShaderMaterial(options);
    this.cutout=new T.ShaderMaterial({...options,defines:{CUTOUT:1}});
    this.landMaterials=[this.material,this.cutout];
    this.clear=new T.ShaderMaterial({...options,defines:{GLASS:1},transparent:true,depthWrite:false});
    this.water=new T.ShaderMaterial({vertexShader:waveVertex,fragmentShader:waveFragment,uniforms,transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true});
    this.sun=new Uint8Array(world.data.length);
    this.grid=[];this.relight=new Set();
    this.land=new MeshWriter(2048);this.lake=new MeshWriter(256);this.glass=new MeshWriter(32);this.foliage=new MeshWriter(1024);
    this.corners=new Float32Array(4);
  }
  async init(progress=()=>{}){
    progress(0,'Lighting the valley');
    let last=performance.now(),top=0;
    for(const y of this.world.top)top=Math.max(top,y);
    this.sun.fill(255);
    for(let y=top;y>=0;y--){
      for(let z=-R;z<R;z++)for(let x=-R,i=key(x,y,z);x<R;x++,i++)this.sun[i]=this.sunAt(i,x,y,z);
      if(performance.now()-last>11){await frame();last=performance.now();}
    }
    const total=width*width;
    for(let z=-R;z<R;z+=CHUNK)for(let x=-R;x<R;x+=CHUNK){
      const chunk={x,z,land:null,lake:null,glass:null};
      this.chunks.set(`${x/CHUNK},${z/CHUNK}`,chunk);this.grid.push(chunk);this.build(chunk);
      const n=this.grid.length;
      if(n===total||n%32===0||performance.now()-last>11){
        progress(n/total,`Building terrain · ${n} / ${total}`);
        if(n!==total){await frame();last=performance.now();}
      }
    }
  }
  sunAt(i,x,y,z){
    if(opaque[this.world.data[i]])return 0;
    if(y===HEIGHT-1||x===-R||z===R-1)return 255;
    const l=this.sun,a=i+AREA;
    return Math.min(255,l[a-1]*.54+l[a-1+SIZE]*.28+l[a]*.18+1.7)|0;
  }
  // Only opaque cells store zero. Find the changed occluders in dirty chunks,
  // then propagate through the dependent cells below until the values agree.
  updateLight(){
    const {data,dirty,top}=this.world,light=this.sun;
    let x0=R,x1=-R,z0=R,z1=-R,high=-1,low=HEIGHT;
    for(const id of dirty){
      const chunk=this.chunks.get(id);
      for(let z=chunk.z;z<chunk.z+CHUNK;z++)for(let x=chunk.x;x<chunk.x+CHUNK;x++){
        let i=key(x,0,z);
        const end=Math.max(chunk.high,top[i]);
        for(let y=0;y<=end;y++,i+=AREA){
          if((light[i]===0)===!!opaque[data[i]])continue;
          x0=Math.min(x0,x);x1=Math.max(x1,x);z0=Math.min(z0,z);z1=Math.max(z1,z);
          high=Math.max(high,y);low=Math.min(low,y);
        }
      }
    }
    for(let y=high;y>=0;y--){
      let changed=false;
      for(let z=z0;z<=z1;z++)for(let x=x0,i=key(x0,y,z);x<=x1;x++,i++){
        const next=this.sunAt(i,x,y,z);if(light[i]===next)continue;
        light[i]=next;changed=true;
        // A corner samples the adjacent column, including across chunk seams.
        const a=Math.max(0,Math.floor((x+R-1)/CHUNK)),b=Math.min(width-1,Math.floor((x+R+1)/CHUNK));
        const c=Math.max(0,Math.floor((z+R-1)/CHUNK)),d=Math.min(width-1,Math.floor((z+R+1)/CHUNK));
        for(let cz=c;cz<=d;cz++)for(let cx=a;cx<=b;cx++)this.relight.add(this.grid[cz*width+cx]);
      }
      if(!changed&&y<=low)break;
      x1=Math.min(R-1,x1+1);z0=Math.max(-R,z0-1);
    }
  }
  sync(camera,frustum,limit){
    const {dirty}=this.world;
    if(dirty.size){
      this.updateLight();
      for(const id of dirty){const chunk=this.chunks.get(id);this.build(chunk);this.relight.delete(chunk);}
      dirty.clear();this.lastCamera.x=Infinity;
    }else if(this.relight.size){
      // Geometry edits are immediate. Distant shadow-only changes can be staggered.
      const chunk=this.relight.values().next().value;this.relight.delete(chunk);this.build(chunk);
    }
    for(const chunk of this.grid){
      chunk.land?.cull(camera,frustum,limit);
      chunk.lake?.cull(camera,frustum,limit);
      chunk.glass?.cull(camera,frustum,limit);
    }
    if(this.lastCamera.equals(camera))return;
    this.lastCamera.copy(camera);
    const lamps=this.uniforms.lamps.value,distances=this.lampDistances;
    distances.fill(43*43);let count=0;
    for(const i of this.world.lights){
      const x=i%SIZE-R+.5,y=Math.floor(i/AREA)+.5,z=Math.floor(i%AREA/SIZE)-R+.5;
      const d=(camera.x-x)**2+(camera.y-y)**2+(camera.z-z)**2;
      if(d>=distances[5])continue;
      let k=5;
      while(k&&d<distances[k-1]){distances[k]=distances[k-1];lamps[k].copy(lamps[k-1]);k--;}
      distances[k]=d;lamps[k].set(x,y,z);count=Math.min(6,count+1);
    }
    this.uniforms.lampCount.value=count;
  }
  build(chunk){
    const {world,sun:light,land,lake,glass,foliage,corners}=this,{data}=world;
    land.reset();lake.reset();glass.reset();foliage.reset();chunk.high=0;
    for(let z=chunk.z;z<chunk.z+CHUNK;z++)for(let x=chunk.x;x<chunk.x+CHUNK;x++){
      const idx=key(x,0,z),top=world.top[idx];
      chunk.high=Math.max(chunk.high,top);
      const veg=.9+noise(x*.14,z*.14,5)*.16+hash(x,z,9)*.067;
      for(let y=0,i=idx;y<=top;y++,i+=AREA){
        const id=data[i]; if(!id)continue;
        if(id===B.WATER){
          if(water(data[i+AREA]))continue;
          const depth=clamp((y-world.heights[idx]+.5)/5,0,1);
          for(const [dx,dy,dz]of faces[2]){
            const a=dx?1:-1,b=dz?SIZE:-SIZE;
            const edge=opaque[data[i+a]]||opaque[data[i+b]]||opaque[data[i+a+b]];
            lake.point(x+dx,y+.82,z+dz,0,depth*255,light[i],edge?0:255);
          }
          lake.quad(WATER);continue;
        }
        if(plant(id)||id===B.TORCH){
          const s=id===B.TORCH?1:(id===B.GRASS?.53:.76)+hash(x,z,50)*.37;
          const a=id===B.TORCH?0:hash(x,z,11)*.36-.18,b=id===B.TORCH?0:hash(x,z,12)*.36-.18;
          const l=(.68+.39*light[i]/255)*veg;
          for(let k=0;k<2;k++){
            for(let j=0;j<4;j++){
              const u=uv[j][0],v=uv[j][1],t=(u-.5)*s;
              const f=(v?1.12:.84)*170;
              foliage.point(x+.5+a+t,y+v*s-.03,z+.5+b+(k?t:-t),id*4+cornerUV[j],veg*f,l*f,light[i]);
            }
            foliage.quad(id===B.TORCH?BOTH:PLANT);
          }
          continue;
        }
        if(opaque[data[i-1]]&&opaque[data[i+1]]&&opaque[data[i-SIZE]]&&opaque[data[i+SIZE]]&&
          opaque[data[i+AREA]]&&(!y||opaque[data[i-AREA]]))continue;
        const mesh=id===B.GLASS?glass:leafy(id)?foliage:land;
        const variation=(id===B.TURF||leafy(id))?veg:.956+hash(x,z,y)*.088;
        const ambient=.32+.68*clamp((y-world.heights[idx]+7)/6,0,1);
        for(let f=0;f<6;f++){
          const h=i+offsets[f],nb=data[h];
          if(opaque[nb]||nb===id||(!y&&f===3))continue;
          const tile=tileFor(id,f),base=variation*shade[f];
          for(let j=0;j<4;j++){
            const c=faces[f][j],a=h+c[3],b=h+c[4],d=h+c[5];
            const e1=opaque[data[a]]||0,e2=opaque[data[b]]||0;
            const ao=e1&&e2?.59:1-(e1+e2+(opaque[data[d]]||0))*.132;
            const sun=((light[h]||0)*3+(light[a]||0)+(light[b]||0)+(light[d]||0))/1530;
            const lum=base*ao*(.65*ambient+.38*sun);
            corners[j]=lum;
            mesh.point(x+c[0],y+c[1],z+c[2],tile*4+cornerUV[j],base*ambient*170,lum*170,sun*255);
          }
          mesh.quad(1<<f,corners[0]+corners[2]<corners[1]+corners[3]);
        }
      }
    }
    const split=land.vertices/4;
    land.append(foliage);
    chunk.land=land.commit(this.scene,chunk.land,this.landMaterials,chunk.x,chunk.z,CHUNK);
    if(chunk.land)chunk.land.cutout=split;
    chunk.lake=lake.commit(this.scene,chunk.lake,this.water,chunk.x,chunk.z,CHUNK);
    chunk.glass=glass.commit(this.scene,chunk.glass,this.clear,chunk.x,chunk.z,CHUNK);
  }
}
