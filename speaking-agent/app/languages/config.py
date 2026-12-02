"""
Language profiles and level configurations for the 5 target languages:
German, French, Spanish, Japanese, English.
"""

from typing import Dict, List
from pydantic import BaseModel
from app.core.models import TargetLanguage, ProficiencyLevel


class LanguageProfile(BaseModel):
    """Configuration profile for a target language supported by ISML Speaking Coach."""
    code: TargetLanguage
    name: str
    stt_code: str
    default_voice: str
    allowed_levels: List[ProficiencyLevel]


LANGUAGE_REGISTRY: Dict[TargetLanguage, LanguageProfile] = {
    TargetLanguage.GERMAN: LanguageProfile(
        code=TargetLanguage.GERMAN,
        name="German",
        stt_code="de",
        default_voice="alloy",
        allowed_levels=[
            ProficiencyLevel.A1, ProficiencyLevel.A2, ProficiencyLevel.B1,
            ProficiencyLevel.B2, ProficiencyLevel.C1, ProficiencyLevel.C2,
        ],
    ),
    TargetLanguage.FRENCH: LanguageProfile(
        code=TargetLanguage.FRENCH,
        name="French",
        stt_code="fr",
        default_voice="alloy",
        allowed_levels=[
            ProficiencyLevel.A1, ProficiencyLevel.A2, ProficiencyLevel.B1,
            ProficiencyLevel.B2, ProficiencyLevel.C1, ProficiencyLevel.C2,
        ],
    ),
    TargetLanguage.SPANISH: LanguageProfile(
        code=TargetLanguage.SPANISH,
        name="Spanish",
        stt_code="es",
        default_voice="alloy",
        allowed_levels=[
            ProficiencyLevel.A1, ProficiencyLevel.A2, ProficiencyLevel.B1,
            ProficiencyLevel.B2, ProficiencyLevel.C1, ProficiencyLevel.C2,
        ],
    ),
    TargetLanguage.JAPANESE: LanguageProfile(
        code=TargetLanguage.JAPANESE,
        name="Japanese",
        stt_code="ja",
        default_voice="alloy",
        allowed_levels=[
            ProficiencyLevel.N5, ProficiencyLevel.N4, ProficiencyLevel.N3,
            ProficiencyLevel.N2, ProficiencyLevel.N1,
        ],
    ),
    TargetLanguage.ENGLISH: LanguageProfile(
        code=TargetLanguage.ENGLISH,
        name="English",
        stt_code="en-US",
        default_voice="alloy",
        allowed_levels=[
            ProficiencyLevel.A1, ProficiencyLevel.A2, ProficiencyLevel.B1,
            ProficiencyLevel.B2, ProficiencyLevel.C1, ProficiencyLevel.C2,
        ],
    ),
    TargetLanguage.KOREAN: LanguageProfile(
        code=TargetLanguage.KOREAN,
        name="Korean",
        stt_code="ko",
        default_voice="alloy",
        allowed_levels=[
            ProficiencyLevel.LEVEL_1, ProficiencyLevel.LEVEL_2, ProficiencyLevel.LEVEL_3,
            ProficiencyLevel.LEVEL_4, ProficiencyLevel.LEVEL_5, ProficiencyLevel.LEVEL_6,
        ],
    ),
}


def get_language_profile(language: TargetLanguage) -> LanguageProfile:
    """Retrieve the language profile or default to English."""
    return LANGUAGE_REGISTRY.get(language, LANGUAGE_REGISTRY[TargetLanguage.ENGLISH])

