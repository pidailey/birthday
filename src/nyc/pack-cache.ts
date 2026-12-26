// Immutable compressed bytes only. Decoded tiles and GPU objects stay with CityWorld.
type RequestFn = (input: string, init: RequestInit) => Promise<Response>;

export async function readLimited(response: Response, limit: number) {
  const declared = Number(response.headers.get("content-length") ?? 0);
  if (!response.body || !Number.isSafeInteger(declared) || declared < 0 || declared > limit) {
    void response.body?.cancel().catch(() => {});
    throw Error("City response exceeds budget.");
  }
  const reader = response.body.getReader();
  let size = 0;
  const chunks: Uint8Array[] = [];
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) throw Error("City stream exceeds budget.");
      chunks.push(value);
    }
  } finally {
    void reader.cancel().catch(() => {});
  }
  if (!size) throw Error("Empty city response.");
  const out = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { out.set(chunk, offset); offset += chunk.length; }
  return out.buffer;
}

export async function download(url: string, limit: number, range?: string,
  request: RequestFn = fetch, timeout = 12000, cache: RequestCache = "force-cache") {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const response = await request(url, {
      signal: controller.signal, cache, headers: range ? { Range: range } : undefined,
    });
    if (response.status !== 200 && !(range && response.status === 206)) {
      throw Error("City data unavailable.");
    }
    return { response, bytes: await readLimited(response, limit) };
  } catch (error) {
    controller.abort();
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

export class PackCache {
  private readonly lru = new Map<string, ArrayBuffer>();
  private readonly probing = new Map<string, Promise<void>>();
  private readonly ranges = new Set<string>();
  private readonly pending = new Map<string, Promise<Uint8Array<ArrayBuffer>>>();
  private readonly reload = new Set<string>();
  private bytes = 0;
  private readonly request: RequestFn;
  private readonly limit: number;
  private readonly timeout: number;
  constructor(request: RequestFn = fetch, limit = 4 * 1024 * 1024, timeout = 12000) {
    this.request=request;
    this.limit=limit;
    this.timeout=timeout;
  }

  private touch(key: string) {
    const hit = this.lru.get(key);
    if (hit) { this.lru.delete(key); this.lru.set(key,hit); }
    return hit;
  }

  private remove(key: string) {
    const old = this.lru.get(key);
    if (!old) return;
    this.bytes -= old.byteLength;
    this.lru.delete(key);
  }

  private put(key: string, data: ArrayBuffer) {
    if (data.byteLength > this.limit) return;
    this.remove(key);
    while (this.bytes + data.byteLength > this.limit) this.remove(this.lru.keys().next().value!);
    this.bytes += data.byteLength;
    this.lru.set(key,data);
  }

  invalidate(url: string, start: number) {
    this.remove(url);
    const prefix=url+"#"+start+":";
    for(const key of this.lru.keys())if(key.startsWith(prefix))this.remove(key);
    // A failed decoded member must not indefinitely reuse a corrupt HTTP cache entry.
    this.reload.add(url);
  }

  async member(url: string, size: number, start: number, length: number): Promise<ArrayBuffer> {
    if (![size,start,length].every(Number.isSafeInteger) || size > 450000 || start < 0 ||
        length < 1 || start + length > size) throw Error("Unknown city chunk.");
    const requestKey=url+"#"+size+":"+start+":"+length;
    let task=this.pending.get(requestKey);
    if(!task){
      task=this.loadMember(url,size,start,length);
      this.pending.set(requestKey,task);
    }
    try{
      // Each caller owns a copy; simultaneous callers cannot mutate the resident bytes.
      return (await task).slice().buffer;
    }finally{
      if(this.pending.get(requestKey)===task)this.pending.delete(requestKey);
    }
  }

  private async loadMember(url:string,size:number,start:number,length:number):Promise<Uint8Array<ArrayBuffer>>{
    const key = url+"#"+start+":"+length;
    // Serialize only the first capability probe per pack. A 200 supplies all
    // waiting slices. Once 206 is known, independent ranges can run together.
    while (this.probing.has(url)) await this.probing.get(url);
    const full = this.touch(url);
    if (full?.byteLength === size) return new Uint8Array(full,start,length);
    const piece = this.touch(key);
    if (piece?.byteLength === length) return new Uint8Array(piece);
    let release: (() => void) | undefined;
    if (!this.ranges.has(url)) {
      this.probing.set(url,new Promise<void>(resolve => { release = resolve; }));
    }
    try {
      const span = start+"-"+(start+length-1);
      const {response,bytes} = await download(url,size,"bytes="+span,this.request,this.timeout,
        this.reload.has(url)?"reload":"force-cache");
      if (response.status === 206) {
        if (response.headers.get("content-range") !== "bytes "+span+"/"+size || bytes.byteLength !== length)
          throw Error("Invalid city byte range.");
        this.ranges.add(url);
        this.reload.delete(url);
        // A concurrent response may have supplied the full immutable pack.
        // Do not keep a duplicate member in the LRU beside it.
        const resident=this.touch(url);
        if(resident?.byteLength===size)return new Uint8Array(resident,start,length);
        this.put(key,bytes);
        return new Uint8Array(bytes);
      }
      if (bytes.byteLength !== size) throw Error("Invalid city pack.");
      this.ranges.delete(url);
      this.reload.delete(url);
      // A CDN can switch from serving ranges to complete rows. Remove all
      // slice entries for that row before reserving the full row's budget.
      for(const k of this.lru.keys())if(k.startsWith(url+"#"))this.remove(k);
      this.put(url,bytes);
      return new Uint8Array(bytes,start,length);
    } finally {
      if (release) { this.probing.delete(url); release(); }
    }
  }
  stats() { return {bytes:this.bytes, entries:this.lru.size, probing:this.probing.size}; }
}
