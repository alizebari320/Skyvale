import * as T from 'three';
import { hash, clamp } from './world.js';

export const atmosphere=`
  uniform vec3 sunlight,horizon;
  uniform float day,underwater;
  vec3 haze(vec3 c,vec3 p){
    float d=distance(cameraPosition,p);
    float fog=1.-exp(-max(0.,d-6.)*max(0.,d-6.)*.000118);
    vec3 distant=mix(vec3(.105,.18,.34),vec3(.58,.805,1.),day);
    vec3 color=mix(c,mix(distant,horizon,smoothstep(65.,155.,d)),fog*.93);
    return mix(color,mix(c*vec3(.4,.85,1.),vec3(.04,.51,.69)*sunlight,1.-exp(-d*.17)),underwater);
  }`;
export function uniforms(){
  return {time:{value:0},day:{value:1},sunlight:{value:new T.Vector3(1,1,1)},horizon:{value:new T.Vector3()},
    zenith:{value:new T.Vector3()},sunDir:{value:new T.Vector3()},underwater:{value:0}};
}
const skyVertex=`varying vec3 ray;void main(){ray=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`;
const skyFragment=`
  varying vec3 ray;
  uniform vec3 horizon,zenith,sunDir;
  uniform float day,underwater,time;
  void main(){
    vec3 n=normalize(ray);
    float t=pow(clamp((n.y+.02)*1.84,0.,1.),.65);
    vec3 c=mix(horizon,zenith,t);
    vec3 s=sunDir*(day<.3?-1.:1.);
    float d=distance(n,s);
    vec3 celestial=day>.3?vec3(1.,.89,.61):vec3(.58,.82,1.);
    c+=celestial*(.06/(d+.07)+.14*exp(-d*8.));
    vec3 v=abs(n-s);
    if(max(v.y,max(v.x,v.z))<.045)c=celestial*1.4;
    if(day<.65 && n.y>0.){
      vec2 p=floor(n.xz/(n.y+1.)*270.);
      float r=fract(sin(dot(p,vec2(12.98,77.23)))*8358.36);
      c+=step(.9965,r)*(.65-day)*(.86+.22*sin(time*2.+r*10000.));
    }
    gl_FragColor=vec4(mix(c,vec3(.07,.55,.69),underwater),1.);
  }`;

export class Sky {
  constructor(scene,u){
    this.u=u;
    this.dome=new T.Mesh(new T.SphereGeometry(285,32,16),new T.ShaderMaterial({uniforms:u,vertexShader:skyVertex,fragmentShader:skyFragment,side:T.BackSide,depthWrite:false}));
    this.dome.renderOrder=-10;this.dome.frustumCulled=false;scene.add(this.dome);
    const positions=[],colors=[];
    const cube=new T.BoxGeometry(1,1,1).toNonIndexed();
    const {position,normal}=cube.attributes;
    for(let i=0;i<64;i++){
      const a=hash(i,22)*Math.PI*2,dist=72+hash(i,23)*125;
      const x=Math.cos(a)*dist,z=Math.sin(a)*dist,y=27+hash(i,13)*43;
      const size=.62+hash(i,21)*.67;
      for(let k=0;k<6;k++){
        const w=5+hash(i,k,3)*18,d=5+hash(i,k,4)*9,h=1+hash(i,k,5)*5;
        const dx=(hash(i,k,1)-.5)*23,dz=(hash(i,k,2)-.5)*10;
        for(let n=0;n<position.count;n++){
          positions.push(x+size*(dx+position.getX(n)*w),y+size*(k%2+(position.getY(n)+.5)*h),z+size*(dz+position.getZ(n)*d));
          const shadow=normal.getY(n)<0?1:normal.getX(n)>.5?.46:normal.getZ(n)<0?.31:0;
          colors.push(1.-shadow*.15,1.-shadow*.09,1.-shadow*.018);
        }
      }
    }
    const cloud=new T.BufferGeometry();
    cloud.setAttribute('position',new T.Float32BufferAttribute(positions,3));cloud.setAttribute('tint',new T.Float32BufferAttribute(colors,3));
    const mat=new T.ShaderMaterial({uniforms:u,vertexShader:`attribute vec3 tint;varying vec3 vTint;varying vec3 vPos;
      void main(){vTint=tint;vPos=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(vPos,1.);}`,
    fragmentShader:`varying vec3 vTint,vPos;uniform vec3 horizon,sunlight;uniform float day;
      void main(){float d=length(cameraPosition-vPos);vec3 c=vTint*sunlight*mix(vec3(.54,.56,.68),vec3(1.02),day);
      gl_FragColor=vec4(mix(c,horizon,smoothstep(120.,260.,d)*.78),1.);}`});
    this.clouds=new T.Mesh(cloud,mat);scene.add(this.clouds);
  }
  update(position,minutes,time,submerged){
    const u=this.u,a=(minutes/720-.5)*Math.PI, altitude=Math.sin(a);
    const day=clamp((altitude+.19)*2.25,0,1),gold=(1-Math.abs(2*day-1))*.88;
    u.day.value=day;u.underwater.value=+submerged;u.time.value=time;
    u.sunDir.value.set(Math.cos(a)*.83,altitude*.74,-Math.cos(a)*.61-.06).normalize();
    u.horizon.value.set(.11+.66*day+.35*gold,.16+.77*day+.05*gold,.32+.68*day-.16*gold);
    u.zenith.value.set(.018+.049*day+.24*gold,.043+.49*day,.15+.81*day);
    u.sunlight.value.set(.28+.72*day+.21*gold,.36+.64*day-.045*gold,.56+.44*day-.19*gold);
    this.dome.position.copy(position);this.clouds.position.set(position.x*.8+Math.sin(time*.005)*42,0,position.z*.8);
    this.clouds.visible=!submerged;
  }
}
