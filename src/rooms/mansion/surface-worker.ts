import {generateMarbleMaps,marbleTextureSizes} from "./marble-surface.ts";
import {generateMasonryMaps,masonryMapSize} from "./masonry-surface.ts";

self.onmessage=({data:mobile}:MessageEvent<boolean>)=>{
  const {tile,stone}=marbleTextureSizes(mobile),size=masonryMapSize(mobile);
  const maps={
    tile:generateMarbleMaps(tile,2),stone:generateMarbleMaps(stone,1),
    limestone:generateMasonryMaps(size,"limestone"),plaster:generateMasonryMaps(size,"plaster")
  };
  self.postMessage(maps,{transfer:Object.values(maps).flatMap(m=>[m.pixels.buffer,m.linear.buffer])});
};
