"""An `other:<slug>` style (allowed by the vocabulary) gives a valid auto tag, the same slug as the builder."""
from cof_cli.validate import auto_tags


def test_other_style_tag_is_slugged():
    m = {"presets": {"p1": {"identity": "i1", "style": "other:duotone"}}, "default_preset": "p1",
         "identities": {"i1": {"morphology": {"class": "human"}}}, "elements": {}, "languages": ["en"]}
    tags = auto_tags(m)
    assert "style-other-duotone" in tags
    assert all(":" not in t for t in tags)
