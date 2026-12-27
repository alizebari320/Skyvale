import { B, colors, plant } from './items.js';
import { hash, clamp } from './world.js';

export function canvas(w,h=w){const c=document.createElement('canvas');c.width=w;c.height=h;return c;}
export function tint(hex,factor){
  const n=parseInt(hex.replace('#',''),16);
  return '#'+[n>>16,n>>8&255,n&255].map(x=>clamp(Math.round(x*factor),0,255).toString(16).padStart(2,'0')).join('');
}
function pen(c){
  const ctx=c.getContext('2d',{willReadFrequently:true});ctx.imageSmoothingEnabled=false;
  const fill=(x,y,w,h,color)=>{ctx.fillStyle=color;ctx.fillRect(x,y,w,h);};
  const dot=(x,y,color)=>fill(x,y,1,1,color);
  const line=(x1,y1,x2,y2,r,color)=>{
    const l=Math.max(Math.abs(x2-x1),Math.abs(y2-y1),1);
    for(let i=0;i<=l;i++)fill(Math.round(x1+(x2-x1)*i/l),Math.round(y1+(y2-y1)*i/l),r,r,color);
  };
  return {ctx,fill,dot,line};
}
export const SIDE=37,RINGS=38,BIRCH_END=39, SNOW_SIDE=40;
export function tileFor(id,side){
  if(id===B.TURF)return side===2?B.TURF:side===3?B.EARTH:SIDE;
  if(id===B.LOG||id===B.BIRCH)return side===2||side===3?id===B.LOG?RINGS:BIRCH_END:id;
  if(id===B.SNOW && side!==2)return SNOW_SIDE;
  return id;
}
function texture(id){
  const c=canvas(16), {fill,dot,line}=pen(c);
  const rnd=(a,b=0)=>hash(a,b,id+72);
  const grit=(base,amplitude=.17)=>{
    for(let y=0;y<16;y++)for(let x=0;x<16;x++){
      const s=(rnd(x,y)-.5)*.7+(rnd(x>>1,y>>1)-.5)*.74+(rnd(x>>2,y>>2)-.5)*.5;
      dot(x,y,tint(base,1+s*amplitude));
    }
  };
  const marks=(n,palette,w,h,y0=0,range=16)=>{
    for(let i=0;i<n;i++){
      const x=Math.floor(rnd(i,17)*16),y=y0+Math.floor(rnd(i,18)*range);
      fill(x,y,1+Math.floor(w*rnd(i,19)),1+Math.floor(h*rnd(i,20)),palette[i%palette.length]);
    }
  };
  if(!id)return c;
  if(id===B.TURF){
    grit('88c542',.145);
    marks(33,['#9bd047','#7dbd3c','#a3d451','#77b53b','#91c934'],2,1);
  }else if(id===B.EARTH||id===SIDE){
    grit('995936',.26);marks(37,['#bc7950','#7f4e38','#ab693f','#764432','#c78954'],3,2);
    if(id===SIDE)for(let x=0;x<16;x++){
      const h=3+Math.floor(rnd(x,32)*3);
      fill(x,0,1,h+1,'#6b6228');fill(x,0,1,h,tint('70b139',.9+rnd(x,44)*.2));
      fill(x,0,1,2,tint('93cb40',.93+rnd(x,55)*.2));
    }
  }else if(id===B.ROCK||id===B.SLATE||id===B.ROOT||id===B.ORE||id===SNOW_SIDE||id===B.MOSS){
    const base=id===B.SLATE?'596072':id===B.ROOT?'3a3846':'9595a0';
    grit(base,.15);marks(24,[.82,.94,1.11,1.04,.9].map(v=>tint(base,v)),4,2);
    if(id===B.ORE)for(const [x,y]of [[1,3],[6,1],[11,5],[4,7],[8,11],[1,13],[13,12]]){
      fill(x,y,3,3,'#385878');fill(x,y,2,2,'#2bdeda');dot(x,y,'#dbfffc');dot(x+2,y+1,'#53f4ff');
    }
    if(id===SNOW_SIDE)for(let x=0;x<16;x++)fill(x,0,1,4+Math.floor(rnd(x)*5),'#e0eefc');
    if(id===B.MOSS)marks(55,['#849045','#506c36','#75824a'],4,4);
  }else if(id===B.BRICK||id===B.ROOF){
    const base=id===B.BRICK?'9b9eab':'cd4c2f';grit(base,.18);
    for(let y=0;y<16;y+=4)for(let x=y%8?-4:0;x<16;x+=8){
      fill(x,y,8,1,tint(base,1.17));fill(x,y+3,8,1,tint(base,.68));fill(x,y,1,4,tint(base,.76));
      fill(x+2,y+1,1+Math.floor(rnd(x,y)*5),1,tint(base,1.07));
    }
  }else if(id===B.SAND||id===B.PATH){
    const p=id===B.SAND?'f5da97':'d8a15f';grit(p,.13);
    marks(id===B.PATH?34:24,[.87,1.08,1.16,.94].map(v=>tint(p,v)),id===B.PATH?3:2,2);
  }else if(id===B.LOG||id===B.BIRCH){
    if(id===B.BIRCH){grit('e2ddca');marks(12,['#594c49','#a7a094','#554944'],5,2);}
    else{
      for(let x=0;x<16;x++)fill(x,0,1,16,tint('82502e',.7+rnd(x,1)*.5));
      marks(28,['#a26639','#563622','#7a452b','#9a552c'],2,7);
    }
  }else if(id===RINGS||id===BIRCH_END){
    for(let i=0;i<8;i++)fill(i,i,16-i*2,16-i*2,i===0?(id===RINGS?'#693e25':'#ccc4b8'):tint('db9c58',i%2?1.05:.86));
    marks(11,['#bd8248','#f3b76e'],2,1);
  }else if(id===B.PLANK){
    grit('d39451',.15);marks(22,['#e7a965','#b67845','#d48f48'],7,1);
    for(let i=0;i<16;i+=4){fill(0,i,16,1,'#955631');fill(i, i,1,4,'#985932');dot(i+1,i+1,'#f5c780');}
  }else if(id===B.LEAF||id===B.PINE||id===B.GOLD){
    const pal=id===B.LEAF?['#589c2b','#75b72c','#8dc933','#679c20','#9bd539','#75ba33']:
      id===B.PINE?['#225945','#2c7950','#3b8750','#4a975a','#35825b','#439445']:
      ['#e98926','#fca531','#ffb72a','#e77e24','#ffd349','#fbbd31'];
    fill(0,0,16,16,pal[0]);marks(115,pal,4,3);marks(36,pal.slice(1),2,1);
    for(let i=0;i<12;i++)c.getContext('2d').clearRect(Math.floor(rnd(i,30)*16),Math.floor(rnd(i,31)*16),1,1);
  }else if(id===B.GLASS){
    fill(0,0,16,16,'rgba(124,208,226,.32)');
    for(let i=0;i<4;i++){fill(0,i===0?0:15,16,1,'#c4eff1');fill(i===0?0:15,0,1,16,'#c4eff1');}
    line(2,8,8,2,1,'#edffff');line(3,10,6,7,1,'#dcffff');line(9,14,14,9,1,'#f1fcff');
  }else if(id===B.LAMP||id===B.CORE){
    const lamp=id===B.LAMP;
    for(let i=0;i<6;i++)fill(i,i,16-2*i,16-2*i,(lamp?['#482f29','#81462c','#ffa02b','#ffc23c','#ffe76c','#ffffb8']:
      ['#422467','#7c4eab','#994ad6','#d14fff','#f892ff','#ffe9ff'])[i]);
    if(!lamp)for(let i=0;i<8;i++)fill(7-i,Math.abs(i-4)+4,2*i+1,1,i%2?'#fca7ff':'#defdff');
  }else if(id===B.GRASS){
    for(let i=0;i<13;i++){
      const x=3+Math.floor(rnd(i)*10),y=4+Math.floor(rnd(i,2)*9);
      line(x,16,x+(x<8?-2:2),y,1,['#558e26','#80b52b','#98ce30','#6da830'][i%4]);
      fill(x+(x<8?-2:2),y-1,1,3,i%2?'#bada32':'#8fc82a');
    }
  }else if(plant(id)){
    const p=['#df3021','#ffffff','#6566ef','#ffbf0a'][id-B.POPPY];
    for(const [x,y] of [[5,8],[10,4]]){
      line(8,16,x,y,1,'#387b27');line(7,16,x-1,y,1,'#61991e');
      line(8,14,x+(x<8?-2:2),11,2,'#6bb430');line(7,14,x+(x<8?-3:3),11,1,'#9acb33');
      fill(x-2,y-1,5,3,p);fill(x-1,y-2,3,5,p);fill(x-1,y+1,3,2,tint(p,.82));
      fill(x-1,y-2,2,1,tint(p,1.25));fill(x-1,y-1,2,2,id===B.POPPY?'#ff841e':'#ffcf22');
      dot(x,y,'#fffcb4');
    }
  }else if(id===B.TORCH){
    fill(7,7,2,9,'#8c4926');fill(7,8,1,8,'#d38944');fill(6,6,4,3,'#542d25');fill(6,3,4,4,'#ff7b0f');
    fill(7,1,2,5,'#ffc331');fill(7,4,2,3,'#fff78f');
  }else grit(colors[id]||'fff2df',.08);
  return c;
}
export const tiles=Array.from({length:41},(_,i)=>texture(i));

// Red stores the stage at which each pixel fractures. The same texture can
// reveal a continuous mining animation on any face without canvas redraws.
export function fractures(){
  const c=canvas(32),{line,fill}=pen(c);fill(0,0,32,32,'#ffffff');
  const paths=[[[16,16],[19,11],[18,8],[25,4],[26,0]],[[16,16],[10,14],[8,9],[3,7],[0,3]],
    [[16,16],[15,22],[11,24],[12,28],[8,31]],[[16,16],[19,19],[24,18],[27,23],[31,24]],
    [[10,14],[7,17],[4,16],[0,20]],[[19,11],[23,13],[27,10],[31,10]],[[15,22],[18,25],[17,29],[20,31]]];
  for(const [i,path] of paths.entries())for(let j=path.length-1;j>0;j--){
    const stage=Math.round((j+(i>=4?1:0))*.2*255-26);
    line(...path[j-1],...path[j],1,`rgb(${stage},0,0)`);
  }
  return c;
}

// An outlined sprite doubles as a blueprint for the extruded first-person tools.
function outline(source,color='#202034'){
  const c=canvas(source.width,source.height),{ctx,fill}=pen(c);
  for(const [x,y] of [[1,0],[-1,0],[0,1],[0,-1]])ctx.drawImage(source,x,y);
  ctx.globalCompositeOperation='source-in';fill(0,0,c.width,c.height,color);
  ctx.globalCompositeOperation='source-over';ctx.drawImage(source,0,0);return c;
}
function icon(id){
  const c=canvas(24),{fill,line,dot,ctx}=pen(c);
  if(id===B.PICK||id===B.AXE||id===B.BLADE||id===B.DRILL){
    line(3,19,15,7,3,'#643420');line(2,19,15,6,2,'#b96528');line(2,19,15,6,1,'#f3aa49');
    for(let i=0;i<=3;i++){
      line(2+i*2,18-i*2,4+i*2,20-i*2,1,'#4a2930');line(2+i*2,19-i*2,4+i*2,21-i*2,1,'#905035');
    }
    fill(2,20,3,2,'#fca321');dot(2,20,'#fff59a');
    if(id===B.PICK||id===B.DRILL){
      const [shadow,mid,light,glow]=id===B.PICK?['#145074','#058caa','#15dcd9','#8ffff0']:['#60358a','#a140ce','#df6bf5','#ffbcff'];
      // Serrated crystal blade, brass ferrule, wrapped handle.
      const edge=[[2,6],[3,5],[4,4],[5,4],[6,3],[7,3],[8,3],[9,3],[10,3],[11,3],[12,4],[13,4],[14,5],[15,5],[16,6],[17,7],[18,9],[19,10],[19,11],[20,12],[20,13],[20,14],[20,15],[20,16],[20,17],[19,18],[19,19],[18,20],[17,21]];
      for(const [x,y] of edge){const wide=Math.min(4,x-1,22-y);fill(x-wide+1,y,wide,wide,shadow);}
      for(const [x,y]of edge){const w=Math.max(1,Math.min(3,x-2,21-y));fill(x-w+1,y,w,w,mid);}
      for(const [x,y]of edge){fill(x-1,y,2,2,light);dot(x,y,glow);}
      fill(5,4,4,1,'#edffff');fill(19,14,1,3,'#ddffff');dot(3,6,'#e3ffff');
      line(11,7,15,11,2,'#4e3044');line(13,5,17,9,2,'#865025');
      line(12,6,16,10,2,'#ffaf28');line(12,6,16,10,1,'#fff18d');
      line(15,3,19,7,1,'#684232');line(15,4,18,7,1,'#ffb13b');fill(16,4,2,2,'#ffe974');
      fill(13,7,3,3,'#884625');fill(13,7,2,2,'#ffed8b');dot(14,8,glow);
      line(10,9,13,12,1,'#ffd05b');
    }else if(id===B.AXE){
      line(10,4,18,12,3,'#536787');line(10,3,19,12,2,'#b5cddd');
      line(15,8,21,12,1,'#f8ffff');fill(14,7,7,7,'#86a4bb');fill(13,11,7,4,'#bdd8de');
      line(12,14,17,17,2,'#e2fafc');line(17,17,21,13,1,'#ffffff');line(13,6,16,9,2,'#e89228');
      line(14,5,16,7,1,'#ffde80');
    }else{
      line(10,11,19,2,3,'#dd9536');line(9,11,19,1,2,'#fff3b6');line(6,11,12,17,2,'#745093');line(6,11,12,17,1,'#f8b231');
    }
  }else if(id===B.BERRY){
    fill(5,8,14,11,'#a11832');fill(3,10,17,6,'#c5202e');fill(7,18,8,3,'#a41832');
    fill(5,8,12,9,'#f53b2f');fill(7,7,8,12,'#ed2536');fill(3,10,7,5,'#ff5242');fill(5,9,5,3,'#ff6b46');
    fill(6,10,3,2,'#fffbaa');fill(10,5,2,4,'#61352c');fill(12,4,6,3,'#50a523');fill(15,2,5,3,'#87c922');
    fill(7,4,4,2,'#95e03e');dot(12,14,'#ff9971');dot(8,16,'#ffcc6a');
  }else if(id===B.TORCH){
    line(5,19,13,11,3,'#844227');line(5,19,13,11,1,'#ffb94a');line(9,12,12,15,2,'#5b4143');line(10,11,13,14,1,'#eba744');
    fill(12,7,7,6,'#e14b1d');fill(14,4,6,6,'#ff8f0b');fill(12,8,6,4,'#ffc314');fill(15,2,2,5,'#ffb600');fill(19,3,2,4,'#ffdf35');fill(13,9,4,3,'#fffba9');
  }else if(id===B.WINGS){
    for(let i=0;i<5;i++)for(const s of [-1,1])line(11+s*2,10+i,11+s*(9-i),4+i*3,2,i%2?'#a278ff':'#ffeaff');
  }else if(id==='bag'){
    fill(8,2,8,5,'#9b5728');fill(10,3,4,2,'#402830');fill(5,5,14,16,'#974522');fill(3,11,18,8,'#c56a28');fill(6,5,12,14,'#e3822c');
    fill(6,6,12,5,'#ffc164');fill(7,13,10,1,'#6f3825');fill(11,9,3,4,'#643b32');fill(11,10,3,2,'#ffea88');fill(8,15,8,3,'#ffb044');
  }else if(id==='map'){
    for(let i=0;i<3;i++){const x=i*6+3,y=i===1?4:6;fill(x,y,6,14,i===1?'#e6ab51':'#ffe094');fill(x,y+1,6,1,'#fff8c1');}
    line(3,15,9,9,2,'#5eb1ad');line(9,9,20,16,2,'#4cb9d7');fill(13,6,5,3,'#619533');fill(5,10,3,2,'#7fc22e');
    line(12,13,16,17,1,'#c73927');line(12,17,16,13,1,'#c73927');
  }else if(id==='sun'||id==='moon'){
    if(id==='sun'){
      for(let i=0;i<8;i++){const s=Math.sin(i*Math.PI/4),t=Math.cos(i*Math.PI/4);line(Math.round(11+s*8),Math.round(11+t*8),Math.round(11+s*10),Math.round(11+t*10),2,'#ffda47');}
      fill(6,8,12,8,'#ff9b17');fill(8,6,8,12,'#ffab19');fill(7,8,10,7,'#ffda35');fill(9,7,6,10,'#ffe441');fill(8,9,4,2,'#fffbc0');
    }else{fill(6,5,11,14,'#92a6e0');fill(4,7,12,10,'#ddf5ff');fill(7,4,8,15,'#e7fafa');ctx.clearRect(11,3,8,10);fill(14,13,6,3,'#faf8ce');fill(18,5,2,2,'#ffecbf');}
  }else if(plant(id))ctx.drawImage(tiles[id],0,0,24,24);
  else{
    for(const [face,a,b,d,e,x,y,f]of [[4,10,5,0,10,2,7,.89],[0,10,-5,0,10,12,12,.69],[2,10,5,-10,5,12,2,1.08]]){
      ctx.save();ctx.transform(a/16,b/16,d/16,e/16,x,y);ctx.drawImage(tiles[tileFor(id,face)],0,0);
      if(f<1)fill(0,0,16,16,`rgba(14,10,29,${1-f})`);ctx.restore();
    }
  }
  return outline(c);
}
const icons=new Map();
export function sprite(id){if(!icons.has(id))icons.set(id,icon(id));return icons.get(id);}
export function heart(){
  const c=canvas(13,12),{fill}=pen(c);
  for(const [i,row] of ['..###...###..','.#####.#####.','#############','#############','#############','.###########.','..#########..','...#######...','....#####....','.....###.....','......#......'].entries()){
    for(let j=0;j<row.length;j++)if(row[j]==='#')fill(j,i,1,1,'#351f33');
  }
  fill(2,1,3,6,'#ff392d');fill(8,1,3,6,'#ed212a');fill(1,2,5,3,'#ff5544');fill(7,2,5,3,'#ff3935');fill(3,3,7,4,'#fb2534');
  fill(4,6,5,2,'#eb152d');fill(5,8,3,1,'#c51833');fill(6,9,1,1,'#c51833');fill(9,5,2,1,'#b0122a');fill(2,2,2,2,'#fff3c9');fill(4,2,1,1,'#ffad8d');return c;
}
export function portrait(){
  const c=canvas(28),{fill,line,dot}=pen(c);
  fill(0,0,28,28,'#3d7586');fill(0,12,28,16,'#82c6ba');fill(0,19,28,9,'#ffcf88');
  fill(4,22,20,6,'#23243c');fill(2,25,24,3,'#302539');fill(5,23,17,5,'#a45629');fill(9,20,12,8,'#145872');
  fill(5,7,18,14,'#332034');fill(8,12,16,8,'#432238');fill(10,20,11,3,'#391e32');
  fill(9,10,13,10,'#ed8b4c');fill(11,11,11,8,'#ffbf71');fill(12,19,8,2,'#ffac61');
  fill(6,15,3,3,'#ec8442');fill(7,16,1,1,'#ae442a');fill(11,14,3,3,'#ffffff');fill(19,14,3,3,'#ffffe8');
  fill(12,14,2,3,'#272744');fill(20,14,2,3,'#272744');fill(15,19,3,1,'#843c2c');fill(11,18,2,1,'#f67644');
  fill(4,6,20,6,'#321e31');fill(6,3,16,7,'#321e31');fill(9,1,9,3,'#321e31');fill(3,9,4,5,'#321e31');fill(22,5,3,4,'#321e31');
  fill(5,7,17,4,'#813a21');fill(6,5,16,4,'#ac4c24');fill(9,3,8,5,'#c76427');fill(14,4,6,4,'#a94c24');
  fill(7,9,3,6,'#77301f');fill(10,10,4,2,'#9a4025');fill(15,10,3,3,'#602a22');fill(20,9,3,3,'#552222');
  fill(5,7,5,2,'#f19032');fill(8,5,4,2,'#ff9d37');fill(13,3,3,2,'#e97728');
  line(5,10,9,8,1,'#422836');
  for(const x of [9,17]){fill(x,5,7,6,'#372534');fill(x+1,5,5,5,'#fab845');fill(x+2,6,3,3,'#2686a4');fill(x+2,6,2,2,'#89edff');dot(x+2,6,'#ffffff');}
  fill(7,20,5,3,'#153047');fill(8,21,4,2,'#12a7a0');fill(10,22,12,3,'#097e88');fill(11,22,10,1,'#68efd1');fill(12,25,5,2,'#0b9c99');
  fill(6,24,2,4,'#ffb848');fill(21,24,2,4,'#fab449');return c;
}
