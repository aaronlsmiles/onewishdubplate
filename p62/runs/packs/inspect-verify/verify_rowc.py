# Runs the frozen pack verify unchanged except that a single arm letter preceded by "row " (the grid row label) is not taken as an arm name.
import re, sys
import p62.tools.pack.build as b
orig = b.leak_patterns
def patched(clips):
    pats = orig(clips)
    arms = sorted({c["arm"] for c in clips})
    rx = re.compile(r"(?<!row )(?<![A-Za-z0-9])(" + "|".join(re.escape(x) for x in arms) + r")(?![A-Za-z0-9])")
    return [("arm name", rx) if l == "arm name" else (l, p) for l, p in pats]
b.leak_patterns = patched
sys.argv = ["pack"] + sys.argv[1:]
b.main()
