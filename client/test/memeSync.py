"""Background browser check for GIF selection, peer sync, reload and stage use.

Local build is served under the GitHub Pages origin by request interception.
MQTT is real; YouTube is stubbed because this test concerns character rendering.
"""
import json
import mimetypes
import runpy
import shutil
import subprocess
import sys
import time
from pathlib import Path
from urllib.parse import urlparse, unquote
from urllib.request import urlopen
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
DIST = ROOT / 'client/dist'
ORIGIN = 'https://vuongmaidesign.github.io'
FRAMES = """window.__frames = new Map(); window.__nextFrame = 0;
window.requestAnimationFrame = callback => {const id=++window.__nextFrame;window.__frames.set(id,callback);return id;};
window.cancelAnimationFrame = id => window.__frames.delete(id);
window.__drawFrame = () => {const callbacks=[...window.__frames.values()];window.__frames.clear();callbacks.forEach(callback=>callback(performance.now()));};
"""


def run():
    arguments = [value for value in sys.argv[1:] if value != '--live']
    output = Path(arguments[0]).resolve() if arguments else ROOT / 'test-output'
    live = '--live' in sys.argv
    output.mkdir(parents=True, exist_ok=True)
    script = """import {CloudRoomSync} from MODULE;
import http from 'node:http';
let state=null;
const roomId='meme-test-'+Date.now();
const host=new CloudRoomSync({roomId,myUser:{id:'fixture',nickname:'Nhóm mèo',characterId:'dancing-cats',color:'#a7f3d0'}});
host.on('room-state',value=>state=value);
const end=Date.now()+15000;while(!host.connected){if(Date.now()>end)throw new Error('MQTT fixture timeout');await new Promise(r=>setTimeout(r,50));}
host.emit('toggle-stage',{isStage:true});
const server=http.createServer((req,res)=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(state));});
server.listen(0,'127.0.0.1',()=>console.log(JSON.stringify({roomId,port:server.address().port})));
setTimeout(()=>{host.disconnect();server.close();},120000);
""".replace('MODULE', json.dumps((ROOT / 'client/src/services/cloudSync.js').as_uri()))
    fixture = subprocess.Popen([shutil.which('node'), '--input-type=module'], cwd=ROOT, stdin=subprocess.PIPE,
                               stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, encoding='utf-8',
                               creationflags=subprocess.CREATE_NO_WINDOW if sys.platform == 'win32' else 0)
    fixture.stdin.write(script)
    fixture.stdin.close()
    try:
        line = fixture.stdout.readline()
        if not line:
            raise RuntimeError(fixture.stderr.read())
        info = json.loads(line)

        def state():
            with urlopen(f'http://127.0.0.1:{info["port"]}', timeout=2) as response:
                return json.load(response)

        def person(name):
            return next((user for user in reversed(state()['users']) if user['nickname'] == name), None)

        def wait_for(predicate, label):
            deadline = time.time() + 12
            while not predicate():
                if time.time() > deadline:
                    raise RuntimeError('Timed out: ' + label)
                time.sleep(.1)

        stub = runpy.run_path(str(ROOT / 'client/test/browserSync.py'), run_name='meme_fixture')['YT_STUB']
        with sync_playwright() as playwright:
            chrome = Path(r'C:\Program Files\Google\Chrome\Application\chrome.exe')
            browser = playwright.chromium.launch(executable_path=str(chrome) if chrome.exists() else None,
                                                headless=True, args=['--enable-unsafe-swiftshader', '--use-angle=swiftshader'])
            errors = []
            diagnostics = []
            peer_assets = set()

            def new_page(name):
                context = browser.new_context(viewport={'width': 1440, 'height': 900})
                profile = {'id': 'test_a' if name == 'Khán giả A' else 'test_b', 'nickname': name, 'avatar': '🍿', 'color': '#93c5fd'}
                context.add_init_script('if (window === window.top) {' + FRAMES + 'if (!sessionStorage.getItem("cine86_session_user")) sessionStorage.setItem("cine86_session_user",' + json.dumps(json.dumps(profile)) + ');}')
                context.route('**/iframe_api', lambda route: route.fulfill(body=stub, content_type='application/javascript'))

                def local_build(route):
                    relative = unquote(urlparse(route.request.url).path).removeprefix('/xem-chung/')
                    path = (DIST / (relative or 'index.html')).resolve()
                    if not path.is_relative_to(DIST.resolve()) or not path.is_file():
                        return route.abort()
                    mime = 'application/javascript' if path.suffix == '.js' else mimetypes.guess_type(path)[0]
                    route.fulfill(path=path, content_type=mime or 'application/octet-stream')

                if not live:
                    context.route(ORIGIN + '/xem-chung/**', local_build)
                page = context.new_page()
                page.set_default_timeout(20000)
                page.on('pageerror', lambda error: errors.append(str(error)))
                page.on('response', lambda response: diagnostics.append({'url': response.url, 'status': response.status})
                        if '/characters/' in response.url else None)
                if name == 'Khán giả B':
                    page.on('response', lambda response: peer_assets.add(urlparse(response.url).path.rsplit('/', 1)[-1])
                            if '/characters/' in response.url and response.status == 200 else None)
                page.goto(f'{ORIGIN}/xem-chung/?room={info["roomId"]}', wait_until='domcontentloaded')
                page.get_by_role('status').filter(has_text='Đã kết nối phòng').wait_for()
                return page

            a = new_page('Khán giả A')

            def wardrobe(page):
                page.get_by_role('button', name='Tủ đồ', exact=True).click()
                try:
                    page.wait_for_function('document.querySelectorAll("[data-meme-status=ready]").length === 4', polling=100)
                except Exception:
                    print(json.dumps({'pageErrors': errors, 'responses': diagnostics,
                                      'cards': page.locator('[data-meme-status]').evaluate_all('(cards)=>cards.map(card=>({id:card.dataset.memeId,status:card.dataset.memeStatus}))'),
                                      'alerts': page.get_by_role('alert').all_text_contents()}, ensure_ascii=True))
                    raise
                return page.get_by_role('dialog', name='Tủ đồ nhân vật')

            def choose(page, nickname, title, character_id):
                dialog = wardrobe(page)
                dialog.get_by_role('button', name=title, exact=True).click()
                dialog.get_by_role('button', name='Lưu nhân vật & Vào rạp', exact=True).click()
                wait_for(lambda: person(nickname) and person(nickname)['characterId'] == character_id, title)

            dialog = wardrobe(a)
            assert dialog.get_by_role('button', name='Mèo nhảy 3D', exact=True).is_disabled()
            assert dialog.get_by_role('button', name='SpongeBob 3D', exact=True).is_disabled()
            a.screenshot(path=str(output / 'meme-wardrobe.png'))
            dialog.get_by_role('button', name='Khá Bảnh múa quạt', exact=True).click()
            dialog.get_by_role('button', name='Lưu nhân vật & Vào rạp', exact=True).click()
            wait_for(lambda: person('Khán giả A')['characterId'] == 'kha-banh', 'save first meme')
            a.get_by_role('button', name='Lên bục', exact=True).click()
            wait_for(lambda: person('Khán giả A')['isStage'], 'stage entry')
            a.wait_for_timeout(6600)
            a.evaluate('window.__drawFrame()')
            b = new_page('Khán giả B')
            b.wait_for_timeout(2500)
            b.evaluate('window.__drawFrame()')
            b.screenshot(path=str(output / 'meme-stage-kha-banh.png'))
            for title, character_id in [('Mèo OIIA', 'oiia-cat'), ('SpongeBob nhảy', 'spongebob-gif'), ('Nhóm mèo nhảy', 'dancing-cats')]:
                choose(a, 'Khán giả A', title, character_id)
                a.wait_for_timeout(250)
            wait_for(lambda: {'kha-banh.gif', 'oiia-cat.gif', 'spongebob.gif', 'dancing-cats.gif'} <= peer_assets, 'peer GIF assets')
            stored = a.evaluate('JSON.parse(sessionStorage.getItem("cine86_session_user")).characterId')
            assert stored == 'dancing-cats', stored
            a.reload(wait_until='domcontentloaded')
            a.get_by_role('status').filter(has_text='Đã kết nối phòng').wait_for()
            dialog = wardrobe(a)
            assert dialog.get_by_role('button', name='Nhóm mèo nhảy', exact=True).get_attribute('aria-pressed') == 'true'
            dialog.get_by_role('button', name='Nhân vật 3D', exact=True).click()
            dialog.get_by_role('button', name='Lưu nhân vật & Vào rạp', exact=True).click()
            wait_for(lambda: person('Khán giả A')['characterId'] == 'classic', 'restore classic')
            assert not errors, errors
            assert a.get_by_role('alert').count() == 0
            assert b.get_by_role('alert').count() == 0
            print(json.dumps({'result': 'PASS', 'publishedApp': live, 'realMQTT': True, 'browserContexts': 2,
                              'gifChoices': 4, 'peerAssets': sorted(peer_assets), 'reloadSelection': stored,
                              'classicRestored': True, 'stageEntry': True, 'pageErrors': errors,
                              'screenshots': str(output)}, ensure_ascii=True))
            browser.close()
    finally:
        fixture.terminate()
        fixture.wait(timeout=10)


if __name__ == '__main__':
    run()
