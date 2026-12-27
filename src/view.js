import * as T from 'three';
import { B, colors, tool, water, plant } from './items.js';
import { hash, project, clamp } from './world.js';
import { Sky, uniforms, atmosphere } from './sky.js';
import { Terrain } from './terrain.js';
import { sprite, tiles, tileFor, tint } from './art.js';

const cubeMesh=new T.BoxGeometry(1,1,1);
const dotVertex=`
  varying vec3 vPos,vColor;
  void main(){
    vec4 pos=modelMatrix*instanceMatrix*vec4(position,1.);
    vPos=pos.xyz;
    vec3 n=normalize(mat3(modelMatrix)*mat3(instanceMatrix)*normal);
    float lighting=.79+.25*dot(n,normalize(vec3(-.5,1.,.75)));
    vColor=instanceColor*(lighting+vec3(.02,.02,.075));
    gl_Position=projectionMatrix*viewMatrix*pos;
  }`;
const dotFragment=`varying vec3 vPos,vColor;
  ${atmosphere}
  void main(){gl_FragColor=vec4(haze(vColor*sunlight,vPos),1.);}`;
const rawColor=new T.Color(), temp=new T.Object3D();
class Cubes {
  constructor(scene,u,limit,held=false){
    const mat=new T.ShaderMaterial({uniforms:u,vertexShader:dotVertex,
      fragmentShader:held?'varying vec3 vColor; void main(){gl_FragColor=vec4(vColor*1.08,1.);}':dotFragment});
    this.mesh=new T.InstancedMesh(cubeMesh,mat,limit);this.mesh.frustumCulled=false;
    this.mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);this.mesh.count=0;scene.add(this.mesh);
  }
  add(x,y,z,w,h,d,color,rz=0,ry=0,rx=0){
    const i=this.mesh.count++;
    temp.position.set(x,y,z);temp.scale.set(w,h,d);temp.rotation.set(rx,ry,rz,'YXZ');temp.updateMatrix();
    this.mesh.setMatrixAt(i,temp.matrix);
    if(typeof color==='string')color=parseInt(color.replace('#',''),16);
    rawColor.setRGB((color>>16)/255,(color>>8&255)/255,(color&255)/255);this.mesh.setColorAt(i,rawColor);
  }
  clear(){this.mesh.count=0;}
  flush(){this.mesh.instanceMatrix.needsUpdate=true;if(this.mesh.instanceColor)this.mesh.instanceColor.needsUpdate=true;}
}

class Hand {
  constructor(u){
    this.scene=new T.Scene();this.cam=new T.OrthographicCamera(-1,1,1,-1,.1,200);this.cam.position.z=80;
    this.voxels=new Cubes(this.scene,u,2048,true);this.mesh=this.voxels.mesh;
    this.block=new T.Group();this.scene.add(this.block);this.materials=new Map();
    this.blockMesh=new T.Mesh(cubeMesh);this.blockMesh.scale.setScalar(12);this.block.add(this.blockMesh);
    this.last=-1;this.change=0;
  }
  equip(id){
    const flat=tool(id)||plant(id)||id===B.TORCH||id===B.BERRY||!id;
    this.block.visible=!flat;this.mesh.visible=flat;this.voxels.clear();this.change=this.last===-1?0:1;this.last=id;
    if(flat&&id){
      const data=sprite(id).getContext('2d').getImageData(0,0,24,24).data;
      for(let row=0;row<24;row++)for(let col=0;col<24;col++){
        const i=(row*24+col)*4;if(data[i+3]<100)continue;
        const color=data[i]*65536+data[i+1]*256+data[i+2];
        const thick=(id===B.PICK||id===B.DRILL)&&row>=5&&row<=10&&col>=12&&col<=17?3.6:2.6;
        this.voxels.add(12-col,12-row,0,1.002,1.002,thick,color);
      }
    }else if(!flat){
      if(!this.materials.has(id)){
        const materials=Array.from({length:6},(_,i)=>{
          const map=new T.CanvasTexture(tiles[tileFor(id,i)]);map.magFilter=T.NearestFilter;map.colorSpace=T.SRGBColorSpace;
          return new T.MeshBasicMaterial({map,color:[0xb8b8cc,0xc8c8d8,0xffffff,0x888888,0xe9e5ed,0x898999][i],transparent:id===B.GLASS,alphaTest:.1});
        });this.materials.set(id,materials);
      }
      this.blockMesh.material=this.materials.get(id);
    }else{
      this.voxels.add(0,-7,0,7,14,7,0x226c70);this.voxels.add(0,0,0,7,3,7,0x9e512c);this.voxels.add(0,4,0,6.8,6,6.8,0xf1ad75);
    }
    this.voxels.flush();
  }
  draw(renderer,p,dt,item,time){
    if(this.last!==item)this.equip(item);
    const aspect=innerWidth/innerHeight, height=aspect<1?75:47;
    this.cam.right=height*aspect/2;this.cam.left=-this.cam.right;this.cam.top=height/2;this.cam.bottom=-height/2;this.cam.updateProjectionMatrix();
    const hit=Math.sin(Math.PI*p.swing),bob=Math.sin(p.walk)*p.moving;
    const x=this.cam.right-(aspect<1?6.6:9.6)+bob*.57-hit*7;
    const y=this.cam.bottom+6.5+Math.sin(2.1*time)*.14+Math.cos(p.walk*2)*p.moving*.35-this.change*11+hit*1.7;
    this.mesh.position.set(x,y,0);this.mesh.rotation.set(-.19-hit*.63,-.53+hit*.44,.1+hit*.83,'ZXY');
    this.block.position.set(x+1,y-.5,0);this.block.rotation.set(.46-hit*.5,-.65,.13+hit*.5);
    this.change=Math.max(0,this.change-dt*7);renderer.clearDepth();renderer.render(this.scene,this.cam);
  }
}

export class View {
  constructor(canvas,world,settings){
    this.world=world;this.settings=settings;
    this.renderer=new T.WebGLRenderer({canvas,antialias:false,powerPreference:'high-performance',alpha:false});
    this.renderer.autoClear=false;
    this.scene=new T.Scene();this.camera=new T.PerspectiveCamera(65,1,.045,310);
    this.u=uniforms();this.sky=new Sky(this.scene,this.u);this.terrain=new Terrain(this.scene,world,this.u);
    this.dynamic=new Cubes(this.scene,this.u,4096);this.hand=new Hand(this.u);
    const edge=new T.EdgesGeometry(new T.BoxGeometry(1.008,1.008,1.008));
    this.indicator=new T.LineSegments(edge,new T.LineBasicMaterial({color:0xfff9d1,transparent:true,opacity:.83}));
    this.scene.add(this.indicator);this.particles=[];
    this.resize();window.addEventListener('resize',()=>this.resize());
  }
  resize(){
    const {renderer,camera}=this;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.6)*this.settings.quality);
    renderer.setSize(innerWidth,innerHeight,false);camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();
  }
  burst(x,y,z,id,n=12){
    for(let i=0;i<n;i++)this.particles.push({x,y,z,vx:Math.random()*4-2,vy:Math.random()*4,vz:Math.random()*4-2,
      t:.28+Math.random()*.32,color:tint(colors[id],.74+Math.random()*.54),size:.05+Math.random()*.105});
  }
  draw(g,dt){
    const {p,time,minutes,target}=g,{camera,renderer,scene,world}=this;
    const bob=.043*Math.sin(p.walk*2)*p.moving;
    camera.position.set(p.x,p.y+1.62+bob,p.z);camera.rotation.set(p.pitch,-p.yaw,bob*.064,'YXZ');
    const fov=this.settings.fov+(p.running?5:0);
    camera.fov+=clamp(dt*7,0,1)*(fov-camera.fov);camera.updateProjectionMatrix();
    const submerged=water(world.get(Math.floor(p.x),Math.floor(p.y+1.62),Math.floor(p.z)));
    this.sky.update(camera.position,minutes,time,submerged);this.terrain.sync(camera.position);
    this.indicator.visible=!!target&&!g.hideHUD;
    if(target)this.indicator.position.set(target.x+.5,target.y+.5,target.z+.5);
    this.details(g,dt);renderer.clear();renderer.render(scene,camera);
    if(!g.hideHUD)this.hand.draw(renderer,p,dt,g.item,time);
  }
  details(g,dt){
    const batch=this.dynamic,add=batch.add.bind(batch),time=g.time;
    batch.clear();
    for(const {x,y,z,type}of this.world.props){
      if(type==='rotor'&&this.world.get(Math.floor(x),Math.floor(y),Math.floor(z)-1)===B.LOG){
        for(let i=0;i<4;i++){
          const a=i*Math.PI/2+.56+Math.sin(time*.18)*.23+time*.15;
          const blade=(r,s,f,w,h,d,c)=>add(x+r*Math.cos(a)-s*Math.sin(a),y+r*Math.sin(a)+s*Math.cos(a),z+f,w,h,d,c,a);
          blade(3.45,0,0,6.9,.23,.24,0x67361f);
          blade(4.45,.83,.01,4.55,1.45,.11,0xfff5d2);
          blade(6.38,.83,.07,.52,1.45,.08,0xd54226);
          blade(4.4,1.56,.07,4.9,.11,.13,0x9f5b2b);
          for(let j=0;j<=4;j++)blade(2.14+j*1.15,.83,.09,.105,1.56,.125,0x915128);
        }
        add(x,y,z+.22,1.08,1.08,.8,0x693522);add(x,y,z+.64,.61,.61,.23,0xfaba52);
      }else if(type==='smoke'&&this.world.get(Math.floor(x),y-1,Math.floor(z))===B.BRICK){
        for(let i=0;i<5;i++){
          const t=(time*.6+i)%5,w=.44+.13*t;
          add(x+t*.56+Math.sin(i)*.21,y+t,z,w,w,w,0xe7e6dd,.12*t);
        }
      }else if(type==='post'){
        add(x,y+1.3,z,.24,2.6,.24,0x7a4124);add(x+.26,y+2.52,z,.94,.18,.22,0x975b2b);
        add(x+.61,y+2.05,z,.32,.55,.32,0xffdb60);
        for(const i of [1.75,2.35])add(x+.61,y+i,z,.42,.12,.42,0x593841);
      }else if(type==='mist'){
        for(let i=0;i<12;i++){
          const t=(time*1.22+hash(i,y))%1;
          add(x+.4*Math.cos(i*45)+Math.sin(i)*t,y+Math.sin(t*Math.PI)*.75,z+Math.cos(i)*t,.16,.19,.17,0xe9ffff,t);
        }
      }
    }
    for(const b of this.world.shrines){
      if(this.world.get(b.x,b.y,b.z)!==B.CORE)continue;
      for(let i=0;i<16;i++){
        const a=i*2.8+time,t=(i+time*1.54)%16;
        add(b.x+.5+.55*Math.sin(a),b.y+.7+t*.56,b.z+.5+.55*Math.cos(a),.13,.31,.13,0xff95fc,time);
      }
    }
    for(const a of g.animals){
      if(Math.hypot(a.x-g.p.x,a.z-g.p.z)>62)continue;
      const co=Math.cos(a.angle),si=Math.sin(a.angle);
      const part=(x,y,z,w,h,d,c,pitch=0)=>add(a.x+x*co+z*si,a.y+y,a.z+z*co-x*si,w,h,d,c,0,a.angle,pitch);
      const walk=Math.sin(time*10)*a.speed;
      if(a.type==='wisp'){
        const h=.9+Math.sin(time*3+a.x)*.21;
        part(0,h,0,.75,.65,.65,0x4d287e);part(0,h+.3,0,.48,.33,.45,0x7846bd);
        for(const s of [-1,1]){part(s*.18,h+.05,.34,.16,.15,.1,0xff8fce);part(s*.4,h+.33,0,.18,.39,.2,0x9a52ed);}
        part(0,h-.42,0,.3,.2,.3,0xe98eff);continue;
      }
      const fox=a.type==='fox',coat=fox?0xf17a23:0xfff5df,face=fox?0xff952c:0x6e4a40;
      part(0,.65,0,.66,fox?.48:.72,1,coat);part(0,.92,.49,.59,.55,.54,face);
      for(const s of [-1,1]){
        part(.2*s,1.23,.45,.15,.2,.15,fox?0x562c23:0x5b372d);
        part(.15*s,.99,.765,.076,.086,.049,0x1b1721);
        for(const k of [-1,1])part(.21*s,.23,.31*k,.14,.44,.16,fox?0x64312d:0x764837,walk*s*k*.44);
      }
      part(0,.82,.78,.33,.19,.2,0xffe5c7);part(0,.88,.887,.13,.09,.045,0x3d2222);
      if(fox){part(0,.65,-.68,.28,.25,.72,coat,.39);part(0,.8,-1.01,.28,.25,.2,0xfff6d5,.39);}
      else part(0,.65,-.48,.36,.3,.28,0xe6d5be);
      part(0,.012,0,.73,.021,1.04,0x557332);
    }
    for(let i=0;i<8;i++){
      const [x,z]=project(-5+i*1.83,41+i%3*5);
      const center=x+Math.sin(time*.18)*8, y=28+(i%3)*1.43+Math.cos(time*.45+i)*.72;
      for(const s of [-1,1])add(center+s*.28,y,z,.6,.105,.19,0x35405a,s*Math.sin(time*4+i)*.51);
    }
    for(const d of this.particles){
      d.x+=dt*d.vx;d.y+=dt*d.vy;d.z+=dt*d.vz;d.vy-=12*dt;d.t-=dt;
      const s=d.size*clamp(d.t*6,0,1);add(d.x,d.y,d.z,s,s,s,d.color,d.t*6,d.t*5);
    }
    this.particles=this.particles.filter(d=>d.t>0);
    batch.flush();
  }
}
