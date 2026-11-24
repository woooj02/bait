"""Real mouse and key input on a private X display (XTEST), for testing the extension's right-click menu, which no
browser automation protocol can reach. Usage: DISPLAY=:7 python3 tools/xinput.py move X Y | click [1|3] | key NAME..."""
import sys, time
from Xlib import X, XK, display
from Xlib.ext import xtest

d = display.Display()


def key(name):
    code = d.keysym_to_keycode(XK.string_to_keysym(name))
    xtest.fake_input(d, X.KeyPress, code); d.sync(); time.sleep(0.04)
    xtest.fake_input(d, X.KeyRelease, code); d.sync(); time.sleep(0.12)


cmd, *args = sys.argv[1:]
if cmd == "move":
    xtest.fake_input(d, X.MotionNotify, x=round(float(args[0])), y=round(float(args[1]))); d.sync()
elif cmd == "click":
    b = int(args[0]) if args else 1
    xtest.fake_input(d, X.ButtonPress, b); d.sync(); time.sleep(0.06)
    xtest.fake_input(d, X.ButtonRelease, b); d.sync()
elif cmd == "key":
    for k in args:
        key(k)
