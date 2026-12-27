// Exact twelve historical source matches, limited to tile 7,4. Coordinate
// keys include the original recorded DBH in inches; no extrapolation or
// source species assignment to any other tree. Full source digest and
// provenance recorded in docs/nyc-tree-species.md.
const pilot:Readonly<Record<string,string>>=Object.freeze({
 "2016,2224,8":"honeylocust",
 "2063,2214,12":"Callery pear",
 "1891,2250,10":"Callery pear",
 "1860,1587,6":"willow oak",
 "1799,1600,8":"willow oak",
 "1997,1558,9":"Sophora",
 "1737,1612,8":"willow oak",
 "2059,2308,16":"ginkgo",
 "2090,1539,8":"Sophora",
 "2167,2285,21":"pin oak",
 "2312,2163,16":"Callery pear",
 "1821,2358,11":"Callery pear"
});
export function pilotHistoricalSpecies(tile:string,px:number,pz:number,dbh:number):string|null{
 return tile==="7,4"&&Number.isInteger(px)&&Number.isInteger(pz)&&Number.isInteger(dbh)?pilot[`${px},${pz},${dbh}`]??null:null;
}
