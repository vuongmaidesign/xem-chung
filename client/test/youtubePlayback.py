"""Verify real YouTube playback, using local app assets or --live GitHub Pages.

Requires Python Playwright and Chromium. Does not mock YouTube or change browser
autoplay policy. Runs headlessly and checks that the real player clock advances.
"""
import argparse
import json
import mimetypes
import time
from pathlib import Path
from urllib.parse import urlparse, unquote
from playwright.sync_api import sync_playwright

DIST = Path(__file__).resolve().parents[1] / 'dist'
ORIGIN = 'https://vuongmaidesign.github.io'
INSTRUMENT = r"""
window.__ytEvents = [];
const captureTimer = setInterval(() => {
  if (!window.YT?.Player || window.YT.Player.__captured) return;
  const Original = window.YT.Player;
  function Capture(id, options) {
    const events = options.events || {};
    for (const name of ['onReady', 'onStateChange', 'onError', 'onAutoplayBlocked']) {
      const previous = events[name];
      events[name] = event => {
        window.__ytEvents.push({ event: name, data: event.data });
        previous?.(event);
      };
    }
    options.events = events;
    window.__ytInitialVideo = options.videoId;
    const player = new Original(id, options);
    window.__realPlayer = player;
    return player;
  }
  Capture.prototype = Original.prototype;
  Capture.__captured = true;
  window.YT.Player = Capture;
  clearInterval(captureTimer);
}, 10);
"""


def run(live=False, video='aqz-KE-bpKQ'):
    with sync_playwright() as playwright:
        chrome = Path(r'C:\Program Files\Google\Chrome\Application\chrome.exe')
        browser = playwright.chromium.launch(
            executable_path=str(chrome) if chrome.exists() else None, headless=True,
            args=['--enable-unsafe-swiftshader', '--use-angle=swiftshader'])
        context = browser.new_context(viewport={'width': 1280, 'height': 720})
        # Keep the 3D scene's initialization and callbacks, without continuously
        # rendering the software WebGL cinema during this media test.
        # Pause only the app's WebGL loop; the external YouTube iframe must keep
        # its own animation/event scheduling for a meaningful playback check.
        context.add_init_script('if (window === window.top) {' + 'window.requestAnimationFrame = () => 0;' + INSTRUMENT + '}')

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
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        try:
            page.goto(f'{ORIGIN}/xem-chung/?room=youtube-smoke-{time.time_ns()}', wait_until='domcontentloaded')
            page.get_by_role('status').filter(has_text='Đã kết nối phòng').wait_for()
            page.get_by_role('button', name='Gửi video', exact=True).click()
            page.get_by_placeholder('https://www.youtube.com/watch?v=…').fill(f'https://youtu.be/{video}')
            page.get_by_role('button', name='Phát ngay bây giờ', exact=True).click()
            page.wait_for_function("id => window.__realPlayer?.getVideoData?.()?.video_id === id && window.__realPlayer.getPlayerState() === 1 && window.__realPlayer.getCurrentTime() > 0.5", arg=video, polling=100)
            first = page.evaluate('window.__realPlayer.getCurrentTime()')
            page.wait_for_timeout(2000)
            second = page.evaluate('window.__realPlayer.getCurrentTime()')
            assert second > first + 0.5, (first, second)
            assert not errors, errors
            print(json.dumps({'result': 'PASS', 'publishedApp': live, 'realYouTube': True,
                              'video': video, 'timeBefore': first, 'timeAfter': second,
                              'state': page.evaluate('window.__realPlayer.getPlayerState()'),
                              'pageErrors': errors}, ensure_ascii=True))
        except Exception:
            diagnostic = page.evaluate("""() => ({ events: window.__ytEvents,
              initialVideo: window.__ytInitialVideo, state: window.__realPlayer?.getPlayerState?.(),
              video: window.__realPlayer?.getVideoData?.(),
              iframes: [...document.querySelectorAll('iframe')].map(frame => frame.src) })""")
            print(json.dumps({'result': 'FAIL', 'diagnostic': diagnostic, 'pageErrors': errors}, ensure_ascii=True))
            raise
        finally:
            browser.close()


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--live', action='store_true')
    parser.add_argument('--video', default='aqz-KE-bpKQ')
    args = parser.parse_args()
    run(live=args.live, video=args.video)
