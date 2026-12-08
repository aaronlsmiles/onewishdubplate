"""Per-clip numbers from one counter's answer."""


def _count(clip, kinds):
    return sum(1 for e in clip["events"] if e["type"] in kinds and e["asked"] == "no")


def added_removed(clip):
    return _count(clip, ("added", "removed"))


def altered(clip):
    return _count(clip, ("altered",))


def colour(clip):
    return clip["colour"] in ("part", "whole")


def m4(clip):
    return clip["guides"], clip["promoted"]


def transient(clip):
    return clip["transient"]
