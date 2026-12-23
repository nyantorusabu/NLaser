"""Actual Ne:Laser entry and canvas controls with loopback-built, synthetic relay responses."""
import asyncio
from contextlib import contextmanager
from hashlib import sha256
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from io import BytesIO
import json
import math
import os
from pathlib import Path
import re
import struct
from threading import Thread
from urllib.parse import parse_qs, urlparse
import wave
import zlib

from playwright.async_api import async_playwright, expect

ROOT = Path(__file__).resolve().parent.parent
API = "https://ne-api.nyaitter.jp"
CLIENT = Path(os.environ.get("NE_QA_WEB", ROOT / "web-dist")).resolve()
CHROMIUM = os.environ.get("QA_BROWSER_PATH", "/tmp/chromium")
WIDTH = int(os.environ.get("QA_WIDTH", "393"))
GLYPH = "a"*32+".png"
EXTERNAL = "d"*32+".wav"
ID = "2be58ad0-7573-4e6e-952e-0a25d94abc31"
VERSION = "2.0"
CURSOR = "01020304-0506-0708-090a-0b0c0d0e0f10"
FILES = f"/api/hub/catalog/{ID}/versions/{VERSION}"
CORS = {"access-control-allow-origin": "*", "cache-control": "no-store"}

def asset_bytes():
    raw = BytesIO()
    with wave.open(raw, "wb") as w:
        w.setparams((1, 2, 48000, 0, "NONE", "not compressed"))
        w.writeframes(b"".join(int(2800*math.sin(i*.09)).to_bytes(2, "little", signed=True) for i in range(96000)))
    return raw.getvalue()

def icon_bytes():
    def chunk(name, payload):
        data=name+payload
        return struct.pack(">I",len(payload))+data+struct.pack(">I",zlib.crc32(data))
    return (b"\x89PNG\r\n\x1a\n"+chunk(b"IHDR",struct.pack(">IIBBBBB",7,7,8,6,0,0,0))+
            chunk(b"IDAT",zlib.compress((b"\0"+b"\x68\x61\xdf\xff"*7)*7))+chunk(b"IEND",b""))

def project(title1,title2,w_audio=False):
    rows=["#"+title1+"/120/0","*ONLYFIRST/01","2/1/0/1/null",
          "#"+title2+"/120/0","*ONLYSECOND/06","2/2/0/1/null",
          "*EXPERTSECOND/09","4/3/0/1/null"]
    targets=[{"isStage":True,"lists":{"chart":["譜面データ/charts",rows]}}]
    if w_audio:
        targets.extend([{"name":"main","costumes":[{"name":"猫","md5ext":GLYPH,"rotationCenterX":3.5,"rotationCenterY":3.5}]},
                        {"name":"MUSIC","sounds":[{"name":title2,"md5ext":EXTERNAL}]}])
    return {"targets":targets}

scratch_bytes=json.dumps(project("Scratch 先頭","Scratch 猫 後半",True),ensure_ascii=False).encode()
ne_bytes=json.dumps({"kind":"rustlaser-map","version":1,"project":project("Ne 先頭","Ne 後半")},
                    ensure_ascii=False).encode()
sha=lambda data:sha256(data).hexdigest()
def card(source,title,row,position,root=None):
    is_ne=source=="ne"
    root=root or (ID if is_ne else 321)
    revision=sha(ne_bytes if is_ne else scratch_bytes)
    key=f"row:{row}"
    return {"source":source,"game":"nelaser" if is_ne else "relaser","id":root,
            "key":f"{source}:{root}:{revision}:{key}","revision":revision,"mapKey":key,
            "sourceRow":row,"position":position,"title":title,"parentTitle":"QA Ne Package" if is_ne else "QA Scratch Project",
            "author":"QA author","cardAuthor":"QA",
            "thumbnail":None if is_ne else f"/api/relay/scratch/thumbnails/{root}",
            "avatar":None if is_ne else "/api/relay/scratch/avatars/777",
            "detailUrl":f"/api/hub/catalog/{root}" if is_ne else f"/api/relay/scratch/projects/{root}",
            "rating":{"average":4.25,"count":12} if is_ne else None,
            "popularity":{"metric":"ne_ratings_count","value":12} if is_ne else {"metric":"scratch_loves","value":23},
            "difficulties":[{"ordinal":0,"name":"ONLYFIRST","level":"01"}] if position==0 else
                [{"ordinal":1,"name":"ONLYSECOND","level":"06"},{"ordinal":2,"name":"EXPERTSECOND","level":"09"}],
            **({"format":"rlmap","version":VERSION,"downloadUrl":FILES+"/file"} if is_ne else {})}

cards=[card("scratch","Scratch 先頭",0,0),card("scratch","Scratch 猫 後半",3,1),
       card("ne","Ne 先頭",0,0),card("ne","Ne 後半",3,1)]

class Serve(SimpleHTTPRequestHandler):
    extensions_map={**SimpleHTTPRequestHandler.extensions_map,".mjs":"text/javascript",".wasm":"application/wasm"}
    def __init__(self,*a,**k):
        super().__init__(*a,directory=str(CLIENT),**k)
    def do_GET(self):
        if self.path.startswith("/play/013/"):
            self.path="/"+self.path.removeprefix("/play/013/")
        super().do_GET()
    def log_message(self,*a): pass

@contextmanager
def local():
    s=ThreadingHTTPServer(("127.0.0.1",0),Serve)
    th=Thread(target=s.serve_forever,daemon=True);th.start()
    try:yield f"http://127.0.0.1:{s.server_port}"
    finally:s.shutdown();s.server_close()

async def main(base):
    async with async_playwright() as playwright:
        browser=await playwright.chromium.launch(executable_path=CHROMIUM)
        ctx=await browser.new_context(viewport={"width":WIDTH,"height":851 if WIDTH==393 else 720},has_touch=True,reduced_motion="reduce")
        page=await ctx.new_page()
        page.set_default_timeout(24000)
        requests=[];outsiders=[];errors=[]
        page.on("pageerror",lambda e:errors.append(str(e)))
        old_started,old_release=asyncio.Event(),asyncio.Event()
        recent_first=0
        wav,icon=asset_bytes(),icon_bytes()
        async def traffic(route):
            nonlocal recent_first
            raw=route.request.url; u=urlparse(raw); path=u.path
            if raw.startswith(base+"/"):
                return await route.continue_()
            if not raw.startswith(API+"/"):
                outsiders.append(raw)
                return await route.abort()
            headers=await route.request.all_headers()
            for name in ("cookie","authorization","referer"): assert name not in headers
            queries={k:v[0] for k,v in parse_qs(u.query,keep_blank_values=True).items()}
            requests.append((path,queries))
            if path in ("/api/relay/maps","/api/relay/maps/recent"):
                q=queries.get("q","")
                source=queries["source"];game=queries["game"]
                items=[x for x in cards if source in ("all",x["source"]) and game in ("all",x["game"])]
                next_cursor=None
                if "cursor" in queries:
                    return await route.fulfill(status=409,json={"error":{"code":"RELAY_CURSOR_EXPIRED"}},headers=CORS)
                if path.endswith("/recent") and source==game=="all" and queries["order"]=="latest":
                    recent_first+=1
                    if recent_first==1:
                        items=items+[card("scratch",f"Scroll fixture {n}",0,0,root=500+n) for n in range(14)]
                        next_cursor=CURSOR
                if q=="古い":
                    old_started.set()
                    await old_release.wait()
                    try:return await route.fulfill(json={"items":[cards[0]],"nextCursor":None,"scratchIndex":{"state":"ready"}},headers=CORS)
                    except Exception:return
                if q=="光猫 🎵":items=[x for x in items if x["position"]==1]
                if q=="停止":return await route.fulfill(status=503,json={"error":{"code":"RELAY_INDEX_UNAVAILABLE"}},headers=CORS)
                if q=="空":items=[]
                if q=="版変更":
                    changed={**cards[1],"revision":"0"*64}
                    changed["key"]=f"scratch:321:{changed['revision']}:row:3"
                    items=[changed]
                return await route.fulfill(json={"items":items,"nextCursor":next_cursor,"scratchIndex":{"state":"ready"}},headers=CORS)
            if path.startswith("/api/relay/scratch/projects/"):
                if path in ("/api/relay/scratch/projects/321","/api/relay/scratch/projects/999"):
                    assert not queries
                    return await route.fulfill(body=scratch_bytes,content_type="application/json",headers=CORS)
                if re.fullmatch(r"/api/relay/scratch/projects/(388537072|321|999)/assets/[a-f0-9]{32}\.(wav|mp3|png)",path):
                    return await route.fulfill(body=icon if path.endswith(".png") else wav,
                                                   content_type="image/png" if path.endswith(".png") else "audio/wav",headers=CORS)
            if re.fullmatch(r"/api/relay/scratch/(avatars|thumbnails)/[0-9]+",path):
                return await route.fulfill(body=icon,content_type="image/png",headers=CORS)
            if path==FILES:
                return await route.fulfill(json={"item":{"id":ID,"version":VERSION,"kind":"map","format":"rlmap",
                                                           "status":"published","title":"QA Ne Package","downloadUrl":FILES+"/file"}},headers=CORS)
            if path==FILES+"/file":
                return await route.fulfill(body=ne_bytes,content_type="application/octet-stream",headers=CORS)
            outsiders.append(raw)
            return await route.abort()
        await ctx.route("**/*",traffic)
        btn=lambda name:page.get_by_role("button",name=name,exact=True)
        async def phase(name):
            await page.wait_for_function("(x)=>document.body.dataset.phase===x",arg=name,timeout=35000)
        async def search_open():
            await btn("Manage Packageを開く").click()
            await btn("譜面を探す").click()
            await expect(page.get_by_role("heading",name="譜面を探す",exact=True)).to_be_visible()
        async def back_from_import():
            await page.keyboard.press("Escape");await phase("songs")
            await btn("Package一覧に戻る").click();await phase("packs")
        await page.goto(base+"/play/013/",wait_until="domcontentloaded")
        await expect(btn("PRESS START")).to_be_enabled(timeout=50000)
        await btn("PRESS START").click();await phase("packs")
        await search_open()
        await expect(btn("Scroll fixture 13")).to_be_attached()
        await page.locator(".nya-scroll").evaluate("el=>{el.scrollTop=el.scrollHeight}")
        await expect(btn("Scroll fixture 13")).to_have_count(0,timeout=14000)
        await expect(btn("Scratch 先頭")).to_be_visible()
        assert recent_first==2
        assert any(args.get("cursor")==CURSOR for _,args in requests)
        await btn("並び順：新着").click();await btn("人気").click()
        await expect(btn("Ne 後半")).to_be_attached()
        await expect(btn("Ne 後半")).to_have_attribute("aria-description",re.compile(r"作品評価 4.3 / 5.*作品の評価件数 12"))
        await btn("ゲーム：すべて").click();await btn("Re:Laser").click()
        await expect(btn("Ne 後半")).to_have_count(0)
        await btn("Ne:Hub").click()
        await expect(page.locator("#nyaddon [role=status]")).to_have_text("公開譜面がありません")
        await btn("ゲーム：Re:Laser").click();await btn("Ne:Laser").click()
        await expect(btn("Ne 後半")).to_be_visible()
        await expect(btn("Scratch 先頭")).to_have_count(0)
        await btn("ゲーム：Ne:Laser").click();await page.locator('[data-nya="option-all"]').click()
        await btn("すべて").click()
        search=page.get_by_role("textbox",name="譜面を検索",exact=True)
        await search.fill("古い")
        await asyncio.wait_for(old_started.wait(),9)
        await search.fill("光猫 🎵")
        await expect(btn("Scratch 猫 後半")).to_be_visible()
        old_release.set()
        await expect(btn("Scratch 先頭")).to_have_count(0)
        await btn("並び順：関連順").click();await btn("評価が高い順").click()
        await expect(btn("Ne 後半")).to_be_visible()
        assert any(path=="/api/relay/maps" and args.get("q")=="光猫 🎵" and args.get("sort")=="rating" for path,args in requests)
        assert any(path.endswith("/recent") and args.get("order")=="popular" and args.get("source")=="ne" and args.get("game")=="nelaser" for path,args in requests)
        await btn("Ne 後半").click();await phase("difficulty")
        await expect(btn("ONLYSECOND 06")).to_be_visible()
        await expect(btn("ONLYFIRST 01")).to_have_count(0)
        await back_from_import();await search_open()
        await page.get_by_role("textbox",name="譜面を検索",exact=True).fill("版変更")
        await expect(btn("Scratch 先頭")).to_have_count(0)
        await btn("Scratch 猫 後半").click()
        await expect(page.locator("#nyaddon [role=status]")).to_contain_text("版が検索結果と一致しません")
        assert not any(path.endswith("/321/assets/"+EXTERNAL) for path,_ in requests)
        await page.get_by_role("textbox",name="譜面を検索",exact=True).fill("")
        await btn("Scratch 猫 後半").click();await phase("difficulty")
        await expect(btn("EXPERTSECOND 09")).to_be_visible()
        await expect(btn("ONLYFIRST 01")).to_have_count(0)
        assert any(path.endswith("/321/assets/"+EXTERNAL) for path,_ in requests)
        assert any(path.endswith("/321/assets/"+GLYPH) for path,_ in requests)
        await back_from_import()
        await btn("Manage Packageを開く").click();await btn("ScratchプロジェクトURL").click()
        field=page.get_by_role("textbox",name="ScratchプロジェクトURL",exact=True)
        await field.fill("https://scratch.mit.edu/projects/999/?token=ignored")
        await btn("インポート").click();await phase("songs")
        assert any(path.endswith("/projects/999") and not q for path,q in requests)
        assert not outsiders,outsiders
        assert not errors,errors
        print(f"PASS browser width {WIDTH}: real Play entry, scoped boot/import audio+glyphs, recipe search & recent, source/game/filter/sort, cursor reset, stale response ignored, exact second Map for both sources, stale bytes refused, explicit Scratch URL",flush=True)
        await browser.close()
with local() as address:
    asyncio.run(main(address))
