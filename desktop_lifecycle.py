"""Optional GUI-owned lifetime. Headless/MCP servers keep their normal behavior."""
from contextlib import contextmanager
from threading import Lock, Thread, Timer


class DesktopLifecycle:
    def __init__(self, stop, grace=20):
        self._stop = stop
        self._grace = grace
        self._clients = set()
        self._lock = Lock()
        self._generation = 0
        self._timer = None
        self._active = 0
        self._closing = False

    def _cancel(self):
        self._generation += 1
        if self._timer:
            self._timer.cancel()
            self._timer = None

    def _arm(self, delay):
        self._cancel()
        timer = Timer(delay, self._expire, [self._generation])
        timer.daemon = True
        self._timer = timer
        timer.start()

    def _expire(self, generation):
        with self._lock:
            if generation != self._generation or self._clients or self._closing:
                return
            if self._active:
                self._arm(1)
                return
            self._closing = True
        self._stop()

    def arrive(self, client):
        with self._lock:
            if self._closing or (client not in self._clients and len(self._clients) >= 64):
                return False
            self._clients.add(client)
            self._cancel()
            return True

    def leave(self, client):
        with self._lock:
            if client in self._clients:
                self._clients.remove(client)
                if not self._clients:
                    self._arm(self._grace)

    def quit(self, client, save, view_request=0):
        with self._lock:
            if self._closing or client not in self._clients:
                return None, "当前界面未连接。"
            if len(self._clients) > 1:
                return None, "还有其他浏览器窗口打开了这个程序，先关闭那些窗口。"
            if self._active > view_request:
                return None, "还有操作正在运行，请等它完成再退出。"
            # The caller saves to a separate file, never overwrites the active project.
            result = save()
            self._clients.clear()
            self._cancel()
            self._closing = True
            return result, None

    def stop(self):
        Thread(target=self._stop, daemon=True).start()

    @contextmanager
    def request(self):
        with self._lock:
            admitted = not self._closing
            if admitted:
                self._active += 1
        try:
            yield admitted
        finally:
            if admitted:
                with self._lock:
                    self._active -= 1

    def cancel(self):
        with self._lock:
            self._closing = True
            self._cancel()
