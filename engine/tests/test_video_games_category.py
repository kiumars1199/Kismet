"""Dec 31: Polymarket tags its sports games "games", and video games too: 74 bets on the Steam Awards and GTA VI were listed under Sports."""
from pipeline.common import classify


def test_video_games_are_culture():
    assert classify(["games", "steam", "awards", "pop-culture", "video-games"]) == ("culture", "culture")
    assert classify(["games", "gta", "gta-vi", "pop-culture"])[0] == "culture"


def test_sports_stay_sports():
    assert classify(["games", "sports", "nfl"]) == ("sports", "nfl")
    assert classify(["games"])[0] == "sports"
    assert classify(["games", "pop-culture", "esports", "valve"]) == ("sports", "esports")
    assert classify(["nfl", "nfl-culture", "pop-culture"]) == ("sports", "nfl")
