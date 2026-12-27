export const B = Object.freeze({
  AIR:0, TURF:1, EARTH:2, ROCK:3, SAND:4, LOG:5, LEAF:6, PINE:7, PATH:8,
  PLANK:9, BRICK:10, ROOF:11, PLASTER:12, GLASS:13, SNOW:14, WATER:15,
  GRASS:16, POPPY:17, DAISY:18, IRIS:19, BUTTERCUP:20, ORE:21, LAMP:22,
  BIRCH:23, GOLD:24, SLATE:25, CORE:26, ROOT:27, FALL:28, MOSS:29,
  PICK:30, AXE:31, BERRY:32, BLADE:33, WINGS:34, TORCH:35, DRILL:36
});
export const names = ['Air','Meadow grass','Soil','Granite','Sand','Oak log','Oak leaves',
  'Fir needles','Trail gravel','Oak boards','Stone bricks','Clay shingles','Limestone',
  'Blue glass','Snow','Water','Wild grass','Fire poppy','Daisy','Blue iris','Buttercup',
  'Prism ore','Sun lantern','Birch log','Amber leaves','Slate','Sky core','Deepstone',
  'Cascade','Mossy rock','Prism pickaxe','Woodsman’s axe','Sunberry','Dawnblade',
  'Sky wings','Flame torch','Star drill'];
export const colors = ['000000','84bd43','986041','9396a5','edd293','845032','70ab3b',
  '347451','c19965','c58b52','9395a1','bc4b33','f8dfae','89d7e6','f3faff','31b9d8',
  '82bd39','ef4d3a','fffcec','8282ff','ffbe18','56e5ec','ffba4a','e2dbbe','ef9f2a',
  '5c6179','c76cff','403949','45c5ee','70804c','6bf2fa','d3e8fe','fa4251','ffee91',
  'a983ff','ffb63b','ed96fa'];
export const plant = id => id>=B.GRASS && id<=B.BUTTERCUP;
export const water = id => id===B.WATER || id===B.FALL;
export const solid = id => id>0 && id<=B.MOSS && !water(id) && !plant(id);
export const leafy = id => id===B.PINE || id===B.LEAF || id===B.GOLD;
export const wood = id => [B.LOG,B.BIRCH,B.PLANK,B.ROOF].includes(id) || leafy(id);
export const tool = id => [B.PICK,B.AXE,B.BLADE,B.DRILL,B.WINGS].includes(id);
export const placeable = id => Number.isInteger(id) && (id===B.TORCH ||
  (id>0 && id<=B.MOSS && !water(id) && id!==B.ROOT && id!==B.CORE));
export const collectible = id => placeable(id) || tool(id) || id===B.CORE || id===B.BERRY;
export const recipes = [
  {out:B.PLANK,n:4,cost:[[B.LOG,1]],desc:'Light timber for walls and bridges.'},
  {out:B.BRICK,n:4,cost:[[B.ROCK,3]],desc:'A sturdy stone building block.'},
  {out:B.TORCH,n:5,cost:[[B.PLANK,1],[B.ROCK,1]],desc:'Light up a trail or a dark tunnel.'},
  {out:B.GLASS,n:4,cost:[[B.SAND,3],[B.TORCH,1]],desc:'Clear panes with a blue tint.'},
  {out:B.ROOF,n:6,cost:[[B.EARTH,3],[B.TORCH,1]],desc:'Warm red tiles for a cottage roof.'},
  {out:B.LAMP,n:3,cost:[[B.GLASS,1],[B.TORCH,2]],desc:'A bright, permanent light source.'},
  {out:B.BLADE,n:1,cost:[[B.PLANK,2],[B.ORE,2]],desc:'Defeat night wisps with one strike.'},
  {out:B.DRILL,n:1,cost:[[B.ORE,5],[B.BRICK,4]],desc:'Cut through any material at speed.'},
  {out:B.WINGS,n:1,cost:[[B.CORE,3]],desc:'Unlock flight. Double jump to toggle it.'},
  {out:B.PLANK,n:4,cost:[[B.BIRCH,1]],desc:'Make boards from pale birch wood.'}
];
export const initialBelt = [B.PICK,B.AXE,B.TURF,B.ROCK,B.LOG,B.PLANK,B.GLASS,B.TORCH,B.BERRY];
export const initialBag = {1:32,3:24,5:16,9:24,10:8,13:12,30:1,31:1,32:5,35:8};
export const library = Object.values(B).filter(id=>placeable(id)||tool(id)||id===B.BERRY);

export function inventory(saved){
  const bag={...initialBag},seen=new Set();
  for(const [key,n] of Object.entries(saved.bag||{})){
    const id=Number(key);
    if(collectible(id)&&Number.isSafeInteger(n)&&n>=0)bag[id]=tool(id)?Math.min(n,1):n;
  }
  const belt=initialBelt.map((fallback,i)=>{
    const id=saved.belt?.[i]??fallback;
    if(!collectible(id)||seen.has(id))return B.AIR;
    seen.add(id);return id;
  });
  const slot=Number.isInteger(saved.slot)&&saved.slot>=0&&saved.slot<belt.length?saved.slot:0;
  return {bag,belt,slot};
}

export function craft(bag, recipe) {
  if(!recipes.includes(recipe))return false;
  const owned=bag[recipe.out]??0;
  if(!Number.isSafeInteger(owned+recipe.n)||owned<0||(tool(recipe.out)&&owned))return false;
  if(!recipe.cost.every(([id,n])=>Number.isSafeInteger(bag[id])&&bag[id]>=n))return false;
  for (const [id,n] of recipe.cost) bag[id]-=n;
  bag[recipe.out]=owned+recipe.n;
  return true;
}
export function mineTime(id, item) {
  if (!placeable(id) && id!==B.CORE) return Infinity;
  if (plant(id)||id===B.TORCH) return .09;
  if (item===B.DRILL) return .095;
  if (leafy(id)) return .15;
  if (wood(id)) return item===B.AXE?.18:.72;
  if ([B.TURF,B.SAND,B.SNOW,B.PATH,B.EARTH,B.GLASS].includes(id)) return .26;
  return (id===B.CORE?2:1)*(item===B.PICK?.36:1.05);
}
