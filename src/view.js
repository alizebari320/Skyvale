import * as T from 'three';
import { B, colors, tool, water, plant } from './items.js';
import { hash, project, clamp } from './world.js';
import { Sky, uniforms, atmosphere } from './sky.js';
import { Terrain } from './terrain.js';
import { sprite, tiles, tileFor, fractures } from './art.js';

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
const heldFragment=`varying vec3 vColor,vPos;
  uniform vec3 sunlight;
  uniform float time;
  void main(){
    float crystal=smoothstep(.52,.85,vColor.b)*smoothstep(.22,.6,max(vColor.r,vColor.g));
    float sweep=abs(fract((vPos.x-vPos.y)*.018-time*.22)-.5);
    vec3 light=mix(vec3(1.08),sunlight,.34);
    gl_FragColor=vec4(vColor*light+vec3(.16,.21,.23)*crystal*(1.-smoothstep(.005,.038,sweep)),1.);
  }`;
const temp=new T.Object3D();
class Cubes {
  constructor(scene,u,limit,held=false){
    const mat=new T.ShaderMaterial({uniforms:u,vertexShader:dotVertex,
      fragmentShader:held?heldFragment:dotFragment});
    this.mesh=new T.InstancedMesh(cubeMesh,mat,limit);this.mesh.frustumCulled=false;
    this.mesh.instanceColor=new T.InstancedBufferAttribute(new Uint8Array(limit*3),3,true).setUsage(T.DynamicDrawUsage);
    this.mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);this.mesh.count=0;scene.add(this.mesh);
    this.add=this.add.bind(this);
  }
  add(x,y,z,w,h,d,color,rz=0,ry=0,rx=0){
    if(this.mesh.count===this.mesh.instanceMatrix.count)return;
    const i=this.mesh.count++;
    temp.position.set(x,y,z);temp.scale.set(w,h,d);temp.rotation.set(rx,ry,rz,'YXZ');temp.updateMatrix();
    this.mesh.setMatrixAt(i,temp.matrix);
    const rgb=this.mesh.instanceColor.array;
    rgb[3*i]=color>>16;rgb[3*i+1]=color>>8;rgb[3*i+2]=color;
  }
  clear(){this.mesh.count=0;}
  flush(){
    const {count,instanceMatrix,instanceColor}=this.mesh;
    this.mesh.visible=count>0;
    if(!count)return;
    instanceMatrix.clearUpdateRanges();instanceMatrix.addUpdateRange(0,count*16);instanceMatrix.needsUpdate=true;
    instanceColor.clearUpdateRanges();instanceColor.addUpdateRange(0,count*3);instanceColor.needsUpdate=true;
  }
}

class Hand {
  constructor(u){
    this.scene=new T.Scene();this.cam=new T.OrthographicCamera(-1,1,1,-1,.1,200);this.cam.position.z=80;
    this.voxels=new Cubes(this.scene,u,24*24,true);this.mesh=this.voxels.mesh;
    this.block=new T.Group();this.scene.add(this.block);this.materials=new Map();this.maps=new Map();this.profiles=new Map();
    this.blockMesh=new T.Mesh(cubeMesh);this.blockMesh.scale.setScalar(12);this.block.add(this.blockMesh);
    this.last=-1;this.change=0;
  }
  equip(id){
    const flat=tool(id)||plant(id)||id===B.TORCH||id===B.BERRY||!id;
    this.block.visible=!flat;this.mesh.visible=flat;this.voxels.clear();this.change=this.last===-1?0:1;this.last=id;
    if(flat&&id){
      if(!this.profiles.has(id))this.profiles.set(id,sprite(id).getContext('2d').getImageData(0,0,24,24).data);
      const data=this.profiles.get(id);
      for(let row=0;row<24;row++)for(let col=0;col<24;col++){
        const i=(row*24+col)*4;if(data[i+3]<100)continue;
        const color=data[i]*65536+data[i+1]*256+data[i+2];
        const thick=(id===B.PICK||id===B.DRILL)&&row>=5&&row<=10&&col>=12&&col<=17?3.6:2.6;
        this.voxels.add(12-col,12-row,0,1.002,1.002,thick,color);
      }
    }else if(!flat){
      if(!this.materials.has(id)){
        const materials=Array.from({length:6},(_,i)=>{
          const tile=tileFor(id,i);
          if(!this.maps.has(tile)){
            const tex=new T.CanvasTexture(tiles[tile]);tex.magFilter=T.NearestFilter;tex.colorSpace=T.SRGBColorSpace;
            this.maps.set(tile,tex);
          }
          const map=this.maps.get(tile);
          return new T.MeshBasicMaterial({map,color:[0xb8b8cc,0xc8c8d8,0xffffff,0x888888,0xe9e5ed,0x898999][i],transparent:id===B.GLASS,alphaTest:.1});
        });this.materials.set(id,materials);
      }
      this.blockMesh.material=this.materials.get(id);
    }else{
      this.voxels.add(0,-7,0,7,14,7,0x226c70);this.voxels.add(0,0,0,7,3,7,0x9e512c);this.voxels.add(0,4,0,6.8,6,6.8,0xf1ad75);
    }
    this.voxels.flush();
  }
  resize(aspect){
    const height=aspect<1?75:47;
    this.cam.right=height*aspect/2;this.cam.left=-this.cam.right;this.cam.top=height/2;this.cam.bottom=-height/2;this.cam.updateProjectionMatrix();
    this.inset=aspect<1?6.6:9.6;
  }
  draw(renderer,p,dt,item,time){
    if(this.last!==item)this.equip(item);
    const hit=Math.sin(Math.PI*p.swing),bob=Math.sin(p.walk)*p.moving;
    const recoil=Math.sin(Math.PI*p.swing*2)*hit;
    const x=this.cam.right-this.inset+bob*.6-hit*7;
    const y=this.cam.bottom+6.5+Math.sin(2.1*time)*.14+Math.cos(p.walk*2)*p.moving*.38-this.change*11+hit*1.7+recoil*.85;
    this.mesh.position.set(x,y,0);this.mesh.rotation.set(-.19-hit*.63,-.53+hit*.44,.1+hit*.83+bob*.034,'ZXY');
    this.block.position.set(x+1,y-.5,0);this.block.rotation.set(.46-hit*.5,-.65,.13+hit*.5);
    this.change=Math.max(0,this.change-dt*7);renderer.clearDepth();renderer.render(this.scene,this.cam);
  }
}

function selection(){
  const map=new T.CanvasTexture(fractures());map.magFilter=T.NearestFilter;map.minFilter=T.NearestFilter;
  const material=new T.ShaderMaterial({transparent:true,depthWrite:false,
    uniforms:{cracks:{value:map},progress:{value:0},face:{value:new T.Vector3()}},
    vertexShader:`varying vec2 vUv;varying float hit;uniform vec3 face;
      void main(){vUv=uv;hit=max(0.,dot(face,normal));gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 vUv;varying float hit;uniform sampler2D cracks;uniform float progress;
      void main(){
        vec2 edge=min(vUv,1.-vUv)/max(fwidth(vUv),vec2(.00001));
        float px=min(edge.x,edge.y);
        float outline=1.-smoothstep(1.35,2.,px);
        float crack=step(texture2D(cracks,vUv).r,progress)*hit;
        vec3 color=mix(vec3(1.,.97,.77),vec3(1.,.66,.21),progress);
        color=mix(color,vec3(.11,.08,.12),max(crack,outline*smoothstep(.7,1.25,px)));
        gl_FragColor=vec4(color,max(outline*.93,crack*.84+hit*.058));
      }`});
  const mesh=new T.Mesh(cubeMesh,material);mesh.renderOrder=2;return mesh;
}

const birds=Array.from({length:8},(_,i)=>project(-5+i*1.83,41+i%3*5));
const particleLimit=256;

export class View {
  constructor(canvas,world,settings){
    this.world=world;this.settings=settings;
    this.renderer=new T.WebGLRenderer({canvas,antialias:false,powerPreference:'high-performance',alpha:false});
    this.renderer.autoClear=false;
    this.scene=new T.Scene();this.camera=new T.PerspectiveCamera(65,1,.045,310);
    this.u=uniforms();this.sky=new Sky(this.scene,this.u);this.terrain=new Terrain(this.scene,world,this.u);
    this.dynamic=new Cubes(this.scene,this.u,1024);this.hand=new Hand(this.u);
    this.frustum=new T.Frustum();this.projection=new T.Matrix4();this.sphere=new T.Sphere();
    this.indicator=selection();this.scene.add(this.indicator);
    this.particles=[];this.free=[];
    this.applySettings();window.addEventListener('resize',()=>this.resize());
  }
  async init(progress){
    this.ready??=this.terrain.init(progress);
    await this.ready;
  }
  applySettings(){
    this.distance=clamp(this.settings.distance??112,32,160);
    this.u.fadeRange.value.set((this.distance*.74)**2,this.distance**2);
    this.u.shadows.value=+(this.settings.shadows!==false);
    this.effects=this.settings.particles!==false;
    if(!this.effects)while(this.particles.length)this.free.push(this.particles.pop());
    this.camera.fov=this.settings.fov??65;this.resize();
  }
  resize(){
    const {renderer,camera}=this;
    const ratio=Math.min(window.devicePixelRatio||1,1.6)*clamp(this.settings.quality??1,.5,1.5);
    const w=Math.max(1,innerWidth),h=Math.max(1,innerHeight);
    if(this.width!==w||this.height!==h||renderer.getPixelRatio()!==ratio){
      renderer.setDrawingBufferSize(w,h,ratio);this.width=w;this.height=h;
    }
    camera.aspect=w/h;camera.updateProjectionMatrix();this.hand.resize(camera.aspect);
  }
  visible(x,y,z,r){
    const p=this.camera.position;
    if((x-p.x)**2+(z-p.z)**2>(this.distance+r)**2)return false;
    this.sphere.center.set(x,y,z);this.sphere.radius=r;
    return this.frustum.intersectsSphere(this.sphere);
  }
  burst(x,y,z,id,n=12){
    if(!this.effects)return;
    const rgb=parseInt(colors[id],16);
    for(let i=0;i<n&&this.particles.length<particleLimit;i++){
      const d=this.free.pop()||{},f=.74+Math.random()*.54;
      d.x=x;d.y=y;d.z=z;d.vx=Math.random()*4-2;d.vy=Math.random()*4;d.vz=Math.random()*4-2;
      d.t=.28+Math.random()*.32;d.size=.05+Math.random()*.105;
      d.color=(Math.min(255,(rgb>>16)*f)<<16)|(Math.min(255,(rgb>>8&255)*f)<<8)|Math.min(255,(rgb&255)*f);
      this.particles.push(d);
    }
  }
  draw(g,dt){
    const {p,time,minutes,target}=g,{camera,renderer,scene,world}=this;
    const bob=.043*Math.sin(p.walk*2)*p.moving;
    camera.position.set(p.x,p.y+1.62+bob,p.z);camera.rotation.set(p.pitch,-p.yaw,bob*.064,'YXZ');
    const fov=(this.settings.fov??65)+(p.running?5:0);
    if(camera.fov!==fov){
      camera.fov=Math.abs(fov-camera.fov)<.01?fov:camera.fov+clamp(dt*7,0,1)*(fov-camera.fov);
      camera.updateProjectionMatrix();
    }
    camera.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(this.projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    const eye=camera.position,x=Math.floor(eye.x),y=Math.floor(eye.y),z=Math.floor(eye.z),b=world.get(x,y,z);
    const submerged=b===B.FALL||b===B.WATER&&(eye.y<y+.82||water(world.get(x,y+1,z)));
    this.sky.update(camera.position,minutes,time,submerged);this.terrain.sync(camera.position,this.frustum,this.distance);
    this.indicator.visible=!!target&&!g.hideHUD;
    if(this.indicator.visible){
      const {x,y,z,place,b}=target,{indicator}=this;
      indicator.position.set(x+.5,y+.5,z+.5);indicator.scale.setScalar(1.006);
      if(b===B.TORCH)indicator.scale.set(.38,1.006,.38);
      if(plant(b)){
        const s=(b===B.GRASS?.53:.76)+hash(x,z,50)*.37;
        indicator.position.set(x+.32+hash(x,z,11)*.36,y+s*.5,z+.32+hash(x,z,12)*.36);
        indicator.scale.set(s*.8,s,s*.8);
      }
      const u=indicator.material.uniforms;u.progress.value=Math.min(.99,g.progress||0);
      u.face.value.set(place[0]-x,place[1]-y,place[2]-z);
    }
    this.details(g,dt);renderer.clear();renderer.render(scene,camera);
    if(!g.hideHUD)this.hand.draw(renderer,p,dt,g.item,time);
  }
  details(g,dt){
    const batch=this.dynamic,{add}=batch,time=g.time;
    batch.clear();
    for(const {x,y,z,type}of this.world.props){
      if(!this.effects&&(type==='smoke'||type==='mist'))continue;
      if(!this.visible(x,y,z,type==='rotor'?7.2:type==='smoke'?6.5:3))continue;
      if(type==='rotor'&&this.world.get(Math.floor(x),Math.floor(y),Math.floor(z)-1)===B.LOG){
        for(let i=0;i<4;i++){
          const a=i*Math.PI/2+.56+Math.sin(time*.18)*.23+time*.15;
          const cos=Math.cos(a),sin=Math.sin(a);
          const blade=(r,s,f,w,h,d,c)=>add(x+r*cos-s*sin,y+r*sin+s*cos,z+f,w,h,d,c,a);
          blade(3.45,0,0,6.9,.23,.24,0x67361f);
          blade(4.45,.83,.01,4.55,1.45,.11,0xfff5d2);
          blade(6.38,.83,.07,.52,1.45,.08,0xd54226);
          blade(4.4,1.56,.07,4.9,.11,.13,0x9f5b2b);
          for(let j=0;j<=4;j++)blade(2.14+j*1.15,.83,.09,.105,1.56,.125,0x915128);
        }
        add(x,y,z+.22,1.08,1.08,.8,0x693522);add(x,y,z+.64,.61,.61,.23,0xfaba52);
      }else if(type==='smoke'&&this.world.get(Math.floor(x),y-1,Math.floor(z))===B.BRICK){
        for(let i=0;i<5;i++){
          const t=(time*.6+i)%5,w=(.44+.13*t)*Math.min(1,(5-t)*1.4);
          add(x+t*.56+Math.sin(i+time*.32)*.21,y+t,z,w,w,w,0xe7e6dd,.12*t);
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
    if(this.effects)for(const b of this.world.shrines){
      if(!this.visible(b.x+.5,b.y+5,b.z+.5,5.2)||this.world.get(b.x,b.y,b.z)!==B.CORE)continue;
      for(let i=0;i<16;i++){
        const a=i*2.8+time,t=(i+time*1.54)%16;
        add(b.x+.5+.55*Math.sin(a),b.y+.7+t*.56,b.z+.5+.55*Math.cos(a),.13,.31,.13,0xff95fc,time);
      }
    }
    if(this.effects)for(let i=0;i<this.u.lampCount.value;i++){
      const {x,y,z}=this.u.lamps.value[i];
      if(!this.visible(x,y+.75,z,1.3)||this.world.get(Math.floor(x),Math.floor(y),Math.floor(z))!==B.TORCH)continue;
      for(let j=0;j<3;j++){
        const t=(time*.98+j/3+hash(x,z))%1,s=.082*(1.-t);
        add(x+Math.sin(time*3+j)*t*.21,y+.36+t,z+Math.cos(j)*t*.16,s,s*1.6,s,0xffbb42,time);
      }
    }
    for(const a of g.animals){
      if((a.x-g.p.x)**2+(a.z-g.p.z)**2>62*62||!this.visible(a.x,a.y+.75,a.z,1.55))continue;
      const co=Math.cos(a.angle),si=Math.sin(a.angle);
      const part=(x,y,z,w,h,d,c,pitch=0)=>add(a.x+x*co+z*si,a.y+y,a.z+z*co-x*si,w,h,d,c,0,a.angle,pitch);
      const phase=time*10+a.homeX,walk=Math.sin(phase)*a.speed;
      if(a.type==='wisp'){
        const h=.9+Math.sin(time*3+a.x)*.21;
        part(0,h,0,.75,.65,.65,0x4d287e);part(0,h+.3,0,.48,.33,.45,0x7846bd);
        for(const s of [-1,1]){part(s*.18,h+.05,.34,.16,.15,.1,0xff8fce);part(s*.4,h+.33,0,.18,.39,.2,0x9a52ed);}
        part(0,h-.42,0,.3,.2,.3,0xe98eff);continue;
      }
      const fox=a.type==='fox',coat=fox?0xf17a23:0xfff5df,face=fox?0xff952c:0x6e4a40;
      const rise=Math.abs(walk)*.06,head=rise+Math.sin(time*2.4+a.homeX)*.023;
      const blink=(time+hash(a.homeX,a.homeZ)*5)%5<.13;
      part(0,.65+rise,0,.66,fox?.48:.72,1,coat);part(0,.92+head,.49,.59,.55,.54,face);
      for(const s of [-1,1]){
        part(.2*s,1.23+head,.45,.15,.2,.15,fox?0x562c23:0x5b372d);
        part(.15*s,.99+head,.765,.076,blink?.022:.086,.049,0x1b1721);
        for(const k of [-1,1])part(.21*s,.23,.31*k,.14,.44,.16,fox?0x64312d:0x764837,walk*s*k*.44);
      }
      part(0,.82+head,.78,.33,.19,.2,0xffe5c7);part(0,.88+head,.887,.13,.09,.045,0x3d2222);
      if(fox){
        const angle=.39+.16*Math.sin(time*3+a.homeZ);
        part(0,.65+rise,-.68,.28,.25,.72,coat,angle);
        part(0,.65+rise+.36*Math.sin(angle),-.68-.36*Math.cos(angle),.28,.25,.2,0xfff6d5,angle);
      }
      else part(0,.65,-.48,.36,.3,.28,0xe6d5be);
      if(this.u.shadows.value)part(0,.012,0,.73,.021,1.04,0x557332);
    }
    for(let i=0;i<birds.length;i++){
      const [x,z]=birds[i];
      const center=x+Math.sin(time*.18)*8, y=28+(i%3)*1.43+Math.cos(time*.45+i)*.72;
      if(!this.visible(center,y,z,.74))continue;
      for(const s of [-1,1])add(center+s*.28,y,z,.6,.105,.19,0x35405a,s*Math.sin(time*4+i)*.51);
    }
    for(let i=this.particles.length-1;i>=0;i--){
      const d=this.particles[i];
      d.x+=dt*d.vx;d.y+=dt*d.vy;d.z+=dt*d.vz;d.vy-=12*dt;d.t-=dt;
      if(d.t<=0){
        this.free.push(d);this.particles[i]=this.particles[this.particles.length-1];this.particles.pop();continue;
      }
      if(!this.visible(d.x,d.y,d.z,d.size))continue;
      const s=d.size*clamp(d.t*6,0,1);add(d.x,d.y,d.z,s,s,s,d.color,d.t*6,d.t*5);
    }
    batch.flush();
  }
}
