import * as T from 'three';
import { hash, clamp } from './world.js';

export const atmosphere=`
  uniform vec3 sunlight,horizon;
  uniform float day,underwater;
  uniform vec2 fadeRange;
  vec4 fogAt(vec3 p){
    vec3 delta=p-cameraPosition;
    float d=length(delta);
    if(underwater>.5)return vec4(vec3(.04,.51,.69)*sunlight,1.-exp(-d*.17));
    float falloff=max(0.,d-6.);
    float fog=1.-exp(-falloff*falloff*.000112);
    float edge=smoothstep(fadeRange.x,fadeRange.y,dot(delta.xz,delta.xz));
    vec3 distant=mix(vec3(.105,.18,.34),vec3(.58,.805,1.),day);
    return vec4(mix(distant,horizon,max(edge,smoothstep(65.,155.,d))),mix(fog*.93,1.,edge));
  }
  vec3 haze(vec3 c,vec3 p){
    vec4 fog=fogAt(p);
    return mix(c*mix(vec3(1.),vec3(.43,.86,1.),underwater),fog.rgb,fog.a);
  }`;
export function uniforms(){
  return {time:{value:0},day:{value:1},sunlight:{value:new T.Vector3(1,1,1)},horizon:{value:new T.Vector3()},
    zenith:{value:new T.Vector3()},sunDir:{value:new T.Vector3()},underwater:{value:0},
    fadeRange:{value:new T.Vector2()},shadows:{value:1}};
}
const skyVertex=`varying vec3 ray;void main(){ray=position;gl_Position=(projectionMatrix*modelViewMatrix*vec4(position,1.)).xyww;}`;
const skyFragment=`
  varying vec3 ray;
  uniform vec3 horizon,zenith,sunDir,sunlight;
  uniform float day,underwater,time;
  void main(){
    vec3 n=normalize(ray);
    if(underwater>.5){gl_FragColor=vec4(vec3(.04,.51,.69)*sunlight,1.);return;}
    float t=pow(clamp(max(n.y,0.)*1.77,0.,1.),.71);
    vec3 c=mix(horizon,zenith,t);
    bool moon=sunDir.y<0.;
    vec3 s=moon?-sunDir:sunDir;
    float d=distance(n,s);
    vec3 celestial=moon?vec3(.61,.83,1.):mix(vec3(1.,.58,.27),vec3(1.,.92,.66),day);
    float glare=moon?.46:1.;
    c+=glare*celestial*(.052/(d+.075)+.2*exp(-d*8.));
    // Keep the pixel-art disc square at every point on its arc.
    vec3 right=normalize(cross(s,vec3(0.,1.,0.)));
    vec2 uv=vec2(dot(n,right),dot(n,cross(right,s)));
    float box=max(abs(uv.x),abs(uv.y));
    if(d<.1&&box<.053){
      vec2 pixel=floor(uv*144.);
      float crater=step(length(pixel+vec2(3.,1.)),2.)+step(length(pixel-vec2(3.,4.)),1.);
      c=moon?celestial*(1.12-.18*crater):celestial*(box<.044?1.5:1.13);
    }
    if(day<.65 && n.y>0.){
      vec2 p=floor(n.xz/(n.y+1.)*270.);
      float r=fract(sin(dot(p,vec2(12.98,77.23)))*8358.36);
      c+=step(.9965,r)*(.65-day)*(.92+.22*sin(time*2.+r*10000.))*smoothstep(0.,.18,n.y);
    }
    gl_FragColor=vec4(c,1.);
  }`;

export class Sky {
  constructor(scene,u){
    this.u=u;
    this.dome=new T.Mesh(new T.BoxGeometry(2,2,2),new T.ShaderMaterial({uniforms:u,vertexShader:skyVertex,fragmentShader:skyFragment,side:T.BackSide,depthWrite:false}));
    this.dome.renderOrder=10;this.dome.frustumCulled=false;scene.add(this.dome);
    const mat=new T.ShaderMaterial({uniforms:u,vertexShader:`varying vec3 vTint,vPos;
      void main(){
        float shade=normal.y<0.?1.:normal.x>.5?.5:normal.z<0.?.32:0.;
        vTint=vec3(1.)-shade*vec3(.18,.115,.027);
        vPos=(modelMatrix*instanceMatrix*vec4(position,1.)).xyz;
        gl_Position=projectionMatrix*viewMatrix*vec4(vPos,1.);
      }`,fragmentShader:`varying vec3 vTint,vPos;uniform vec3 horizon,sunlight;uniform float day;
      void main(){float d=length(cameraPosition-vPos);vec3 c=vTint*sunlight*mix(vec3(.48,.53,.67),vec3(1.02),day);
      gl_FragColor=vec4(mix(c,horizon,smoothstep(120.,260.,d)*.78),1.);}`});
    this.clouds=new T.InstancedMesh(new T.BoxGeometry(1,1,1),mat,64*6);
    this.clouds.renderOrder=5;scene.add(this.clouds);
    const m=new T.Matrix4();
    for(let i=0;i<64;i++){
      const a=hash(i,22)*Math.PI*2,dist=72+hash(i,23)*125;
      const x=Math.cos(a)*dist,z=Math.sin(a)*dist,y=27+hash(i,13)*43;
      const size=.62+hash(i,21)*.67;
      for(let k=0;k<6;k++){
        const w=5+hash(i,k,3)*18,d=5+hash(i,k,4)*9,h=1+hash(i,k,5)*5;
        const dx=(hash(i,k,1)-.5)*23,dz=(hash(i,k,2)-.5)*10;
        m.makeScale(size*w,size*h,size*d).setPosition(x+size*dx,y+size*(k%2+h*.5),z+size*dz);
        this.clouds.setMatrixAt(i*6+k,m);
      }
    }
  }
  update(position,minutes,time,submerged){
    const u=this.u,a=(minutes/720-.5)*Math.PI, altitude=Math.sin(a);
    const day=clamp((altitude+.19)*2.25,0,1),gold=clamp(1-Math.abs(altitude-.04)*3.9,0,1);
    u.day.value=day;u.underwater.value=+submerged;u.time.value=time;
    u.sunDir.value.set(Math.cos(a)*.83,altitude*.74,-Math.cos(a)*.61-.06).normalize();
    u.horizon.value.set(.11+.66*day+.4*gold,.16+.77*day+.04*gold,.32+.68*day-.18*gold);
    u.zenith.value.set(.018+.049*day+.29*gold,.043+.49*day,.15+.81*day);
    u.sunlight.value.set(.28+.72*day+.21*gold,.36+.64*day-.045*gold,.56+.44*day-.19*gold);
    this.dome.position.copy(position);this.clouds.position.set(position.x*.8+Math.sin(time*.005)*42,0,position.z*.8);
    this.clouds.visible=!submerged;
  }
}
