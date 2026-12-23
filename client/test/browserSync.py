"""Optional background browser smoke test: python client/test/browserSync.py.

Requires Python Playwright and Chromium. Serves the local build through intercepted
GitHub Pages requests; MQTT uses the real public WSS endpoint. YouTube is stubbed
to test delayed player readiness without streaming media or relying on autoplay.
"""
import json
import mimetypes
import time
from pathlib import Path
from urllib.parse import urlparse, unquote
from playwright.sync_api import sync_playwright

DIST = Path(__file__).resolve().parents[1] / 'dist'
ORIGIN = 'https://vuongmaidesign.github.io'
YT_STUB = r"""
window.YT = { PlayerState: { ENDED: 0, PLAYING: 1, PAUSED: 2 },
  Player: function(id, options) {
    if (!/^[\w-]{11}$/.test(options.videoId || '')) throw new Error('Invalid video id');
    let videoId = options.videoId, time = 0, state = 2;
    const event = value => { state = value; options.events.onStateChange({ data: value, target: this }); };
    this.loadVideoById = value => { videoId = value.videoId; time = value.startSeconds || 0; event(1); };
    this.cueVideoById = value => { videoId = value.videoId; time = value.startSeconds || 0; state = 2; };
    this.seekTo = value => { time = value; };
    this.playVideo = () => event(1);
    this.pauseVideo = () => event(2);
    this.getCurrentTime = () => time;
    this.getDuration = () => 235;
    this.getPlayerState = () => state;
    this.getVideoData = () => ({ video_id: videoId });
    this.setVolume = this.mute = this.unMute = this.destroy = () => {};
    window.__testPlayer = this;
    // The room must survive receiving its state before the IFrame API is ready.
    setTimeout(() => options.events.onReady({ target: this }), 1800);
  }
};
"""


def run():
    errors = []
    network = []
    with sync_playwright() as playwright:
        chrome = Path(r'C:\Program Files\Google\Chrome\Application\chrome.exe')
        browser = playwright.chromium.launch(
            executable_path=str(chrome) if chrome.exists() else None, headless=True,
            args=['--enable-unsafe-swiftshader', '--use-angle=swiftshader'])
        contexts = []

        def new_page():
            context = browser.new_context(viewport={'width': 1280, 'height': 720})
            contexts.append(context)
            # Exercise the scene's player callbacks without continuously rendering
            # two software WebGL cinemas on the test machine.
            context.add_init_script('if (window === window.top) window.requestAnimationFrame = () => 0;')
            context.route('**/iframe_api', lambda route: route.fulfill(body=YT_STUB, content_type='application/javascript'))
            context.route('**/oembed?**', lambda route: route.fulfill(json={'title': 'Smoke test video', 'author_name': 'Test'}))

            def local_build(route):
                pathname = unquote(urlparse(route.request.url).path)
                relative = pathname.removeprefix('/xem-chung/').lstrip('/')
                path = (DIST / (relative or 'index.html')).resolve()
                if not path.is_relative_to(DIST.resolve()) or not path.is_file():
                    return route.abort()
                mime = 'application/javascript' if path.suffix == '.js' else mimetypes.guess_type(path)[0]
                route.fulfill(path=path, content_type=mime or 'application/octet-stream')

            context.route(ORIGIN + '/xem-chung/**', local_build)
            page = context.new_page()
            page.on('pageerror', lambda error: errors.append(str(error)))
            page.on('websocket', lambda socket: network.append({'url': socket.url}))
            page.set_default_timeout(18000)
            return page

        room = f'browser-smoke-{time.time_ns()}'
        url = f'{ORIGIN}/xem-chung/?room={room}'
        host = new_page()
        host.goto(url, wait_until='domcontentloaded')
        host.get_by_role('status').filter(has_text='Đã kết nối phòng').wait_for()
        host.get_by_role('button', name='Gửi video', exact=True).click()
        host.get_by_placeholder('https://www.youtube.com/watch?v=…').fill('https://youtu.be/dQw4w9WgXcQ')
        host.get_by_role('button', name='Kiểm tra', exact=True).click()
        host.get_by_text('Smoke test video', exact=True).wait_for()
        host.get_by_role('button', name='Phát ngay bây giờ', exact=True).click()
        host.wait_for_function("window.__testPlayer?.getVideoData().video_id === 'dQw4w9WgXcQ'", polling=100)

        guest = new_page()
        guest.goto(url, wait_until='domcontentloaded')
        try:
            guest.get_by_role('status').filter(has_text='Đã kết nối phòng').wait_for()
        except Exception:
            print(json.dumps({'errors': errors, 'websockets': network,
                              'hostText': host.locator('body').inner_text()[:1000],
                              'guestText': guest.locator('body').inner_text()[:1000]}, ensure_ascii=True))
            raise
        guest.get_by_text('2 đang online', exact=True).wait_for()
        host.get_by_text('2 đang online', exact=True).wait_for()
        guest.wait_for_function("window.__testPlayer?.getVideoData().video_id === 'dQw4w9WgXcQ'", polling=100)
        chat = guest.get_by_placeholder('Nói gì với cả rạp đi...')
        chat.fill('browser shared chat')
        chat.press('Enter')
        host.get_by_role('button', name='Trò chuyện').click()
        host.get_by_text('browser shared chat', exact=True).first.wait_for()
        # Losing the socket must be visible, and a failed send must keep the input.
        contexts[1].set_offline(True)
        guest.get_by_role('status').filter(has_text='Chưa kết nối phòng').wait_for(timeout=12000)
        chat.fill('keep unsent text')
        chat.press('Enter')
        assert chat.input_value() == 'keep unsent text'
        contexts[1].set_offline(False)
        guest.get_by_role('status').filter(has_text='Đã kết nối phòng').wait_for()
        assert not errors, errors
        print(json.dumps({'result': 'PASS', 'browserContexts': 2, 'realMQTT': True,
                          'sharedVideo': 'dQw4w9WgXcQ', 'latePlayerReady': True,
                          'sharedChat': True, 'offlineStatusAndUnsentInput': True,
                          'reconnect': True, 'pageErrors': errors}, ensure_ascii=True))
        browser.close()


if __name__ == '__main__':
    run()
