"""Captions are English when we have any English: the title, else the start of the speech transcript."""
from detoks.catalog import Video

SPEECH = "Stand still, I am going to rob, hand over your phone. Look at the time now, you are still playing."


def v(**kw):
    return Video(pid=1, duration=10, root_id=1, category="Comedy", **kw)


def test_english_title_wins():
    assert v(title_en="Stay! Robbing mobile phone", asr_en=SPEECH, title_cn="站住").caption == "Stay! Robbing mobile phone"


def test_without_an_english_title_the_caption_is_the_first_sentence_of_the_transcript():
    assert v(title_en="", asr_en=SPEECH, title_cn="站住").caption == "Stand still, I am going to rob, hand over your phone."


def test_long_speech_is_cut_at_a_word_with_an_ellipsis():
    c = v(asr_en="word " * 60).caption
    assert len(c) <= 81 and c.endswith("…") and not c[:-1].endswith(" ")


def test_falls_back_to_the_original_title_when_there_is_no_english():
    assert v(title_cn="站住").caption == "站住"
