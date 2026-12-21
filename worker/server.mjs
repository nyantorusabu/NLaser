const headers={'content-security-policy':"default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; img-src 'self' blob: https://trampoline.turbowarp.org/thumbnails/ https://trampoline.turbowarp.org/avatars/; connect-src 'self' https://trampoline.turbowarp.org https://projects.scratch.mit.edu https://assets.scratch.mit.edu; object-src 'none'; base-uri 'none'; frame-ancestors 'self'",'x-content-type-options':'nosniff'};
function b64bytes(encoded){const raw=atob(encoded),bytes=new Uint8Array(raw.length);for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);return bytes;}
export function createApp(assets, {accountLink}={}) {
  // Append the original compiler output verbatim; request IDs cannot add entries.
  let catalogue;
  return {async fetch(request) {
    const {pathname}=new URL(request.url);
    if(accountLink&&pathname.startsWith('/api/account/nyaitter/')){
     const auth=await accountLink(request);
     if(auth)return auth;
    }
    if(request.method!=='GET'&&request.method!=='HEAD')return new Response('Method not allowed',{status:405,headers});
    if(pathname==='/api/original-catalogue'){
     catalogue??='['+Object.keys(assets).filter(path=>/^\/api\/original-chart\/\d+$/.test(path))
      .sort((a,b)=>Number(a.split('/').at(-1))-Number(b.split('/').at(-1)))
      .map(path=>assets[path][1]).join(',')+']';
     return new Response(request.method==='HEAD'?null:catalogue,{headers:{...headers,
      'content-type':'application/json; charset=utf-8','cache-control':'no-cache'}});
    }
    const asset=Object.hasOwn(assets,pathname)?assets[pathname]:null;
    if(!asset)return new Response('Not found',{status:404,headers});
    const [type,data,binary]=asset;
    return new Response(request.method==='HEAD'?null:binary?b64bytes(data):data,{headers:{...headers,'content-type':type,'cache-control':'no-cache'}});
  }};
}
