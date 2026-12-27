import * as T from 'three';

// World coordinates fit in signed 8.8 fixed point. The four surface bytes
// carry tile + corner, neutral light, shaded light and sky exposure.
const SCALE=256;
export const PLANT=64, BOTH=127, WATER=63;
const FLIP=128;
const grow=(array,n)=>{const bigger=new array.constructor(n);bigger.set(array);return bigger;};

function upload(attribute,count){
  attribute.clearUpdateRanges();attribute.addUpdateRange(0,count);attribute.needsUpdate=true;
}

// One scratch writer per material, reused across the entire world and all edits.
export class MeshWriter {
  constructor(quads){
    this.pos=new Int16Array(quads*12);this.surface=new Uint8Array(quads*16);
    this.flags=new Uint8Array(quads);this.reset();
  }
  reset(){
    this.vertices=0;this.doubles=0;this.low=Infinity;this.high=-Infinity;
  }
  point(x,y,z,tile,base,lit,sky){
    const n=this.vertices++;
    if(n*3===this.pos.length){
      this.pos=grow(this.pos,n*6);this.surface=grow(this.surface,n*8);this.flags=grow(this.flags,n/2);
    }
    this.low=Math.min(y,this.low);this.high=Math.max(y,this.high);
    const p=n*3,s=n*4;
    this.pos[p]=Math.round(x*SCALE);this.pos[p+1]=Math.round(y*SCALE);this.pos[p+2]=Math.round(z*SCALE);
    this.surface[s]=tile;this.surface[s+1]=base;this.surface[s+2]=lit;this.surface[s+3]=sky;
  }
  quad(facing,flip=false){
    this.flags[this.vertices/4-1]=facing|(flip?FLIP:0);
    if(facing&PLANT)this.doubles++;
  }
  append(other){
    if(!other.vertices)return;
    const n=this.vertices+other.vertices;
    if(n*3>this.pos.length){
      this.pos=grow(this.pos,n*6);this.surface=grow(this.surface,n*8);this.flags=grow(this.flags,n/2);
    }
    this.pos.set(other.pos.subarray(0,other.vertices*3),this.vertices*3);
    this.surface.set(other.surface.subarray(0,other.vertices*4),this.vertices*4);
    this.flags.set(other.flags.subarray(0,other.vertices/4),this.vertices/4);
    this.low=Math.min(this.low,other.low);this.high=Math.max(this.high,other.high);
    this.doubles+=other.doubles;this.vertices=n;
  }
  commit(scene,mesh,material,x,z,size){
    const n=this.vertices,quads=n/4,indices=(quads+this.doubles)*6;
    if(mesh&&(!n||mesh.geometry.attributes.position.count<n||mesh.geometry.index.count<indices)){
      scene.remove(mesh);mesh.geometry.dispose();mesh=null;
    }
    if(!n)return null;
    if(!mesh){
      // Reserve a small edit margin. A typical place/dig reuses the VAO and GPU buffers.
      const capacity=quads+Math.max(12,quads>>5),g=new T.BufferGeometry();
      const Index=capacity*4>65535?Uint32Array:Uint16Array;
      g.setAttribute('position',new T.BufferAttribute(new Int16Array(capacity*12),3));
      g.setAttribute('surface',new T.BufferAttribute(new Uint8Array(capacity*16),4));
      g.setIndex(new T.BufferAttribute(new Index((capacity+this.doubles+4)*6),1).setUsage(T.DynamicDrawUsage));
      g.boundingSphere=new T.Sphere();
      mesh=new ChunkMesh(g,material);mesh.flags=new Uint8Array(capacity);
      mesh.bounds=new T.Box3();mesh.frustumCulled=false;
      mesh.scale.setScalar(1/SCALE);mesh.updateMatrix();mesh.matrixAutoUpdate=false;
      scene.add(mesh);
    }
    const {geometry:g,bounds}=mesh,{position,surface}=g.attributes;
    position.array.set(this.pos.subarray(0,n*3));surface.array.set(this.surface.subarray(0,n*4));
    upload(position,n*3);upload(surface,n*4);
    mesh.flags.set(this.flags.subarray(0,quads));mesh.quads=quads;mesh.mask=0;
    // Leave space for swaying foliage and displaced water at the edges.
    bounds.min.set(x-.4,this.low-.1,z-.4);bounds.max.set(x+size+.4,this.high+.1,z+size+.4);
    bounds.getBoundingSphere(g.boundingSphere);
    g.boundingSphere.center.multiplyScalar(SCALE);g.boundingSphere.radius*=SCALE;
    return mesh;
  }
}

class ChunkMesh extends T.Mesh {
  cull(camera,frustum,limit){
    const {min,max}=this.bounds;
    const dx=Math.max(min.x-camera.x,0,camera.x-max.x),dz=Math.max(min.z-camera.z,0,camera.z-max.z);
    const d2=dx*dx+dz*dz;
    this.visible=d2<=limit*limit&&frustum.intersectsBox(this.bounds);
    if(!this.visible)return;
    // Each axis can rule out a whole family of back faces. Re-index only when
    // crossing a chunk plane; turning in place does not upload any terrain.
    const level=Math.floor(camera.y/8)*8;
    const mask=(camera.x>=min.x?1:0)|(camera.x<=max.x?2:0)|
      (camera.y>=min.y?4:0)|(camera.y<=max.y?8:0)|
      (camera.z>=min.z?16:0)|(camera.z<=max.z?32:0)|(d2<72*72?PLANT:0);
    if(this.mask===mask&&this.level===level)return;
    this.mask=mask;this.level=level;
    const {index,attributes}=this.geometry,idx=index.array,pos=attributes.position.array;
    let n=0;
    let cutout=0;
    for(let i=0;i<this.quads;i++){
      const flag=this.flags[i];if(!(flag&mask))continue;
      const facing=flag&127;
      if(facing===4&&pos[i*12+1]>(level+8)*SCALE||facing===8&&pos[i*12+1]<level*SCALE)continue;
      if(i<this.cutout)cutout=n+6;
      const v=i*4;
      if(flag&FLIP){
        idx[n++]=v;idx[n++]=v+1;idx[n++]=v+3;idx[n++]=v+1;idx[n++]=v+2;idx[n++]=v+3;
      }else{
        idx[n++]=v;idx[n++]=v+1;idx[n++]=v+2;idx[n++]=v;idx[n++]=v+2;idx[n++]=v+3;
      }
      if(flag&PLANT){
        idx[n++]=v+2;idx[n++]=v+1;idx[n++]=v;idx[n++]=v+3;idx[n++]=v+2;idx[n++]=v;
      }
    }
    if(Array.isArray(this.material)){
      this.geometry.clearGroups();
      if(cutout)this.geometry.addGroup(0,cutout,0);
      if(n>cutout)this.geometry.addGroup(cutout,n-cutout,1);
    }
    this.geometry.setDrawRange(0,n);if(n)upload(index,n);
  }
}
