"""
Pre-flight environment verification script for ISML Speaking Agent.
Validates Python runtime, dependencies, settings, and provider availability.
"""

import sys
import platform

print("=" * 60)
print("ISML Speaking Agent — Environment Pre-Flight Verification")
print("=" * 60)

# 1. Verify Python Version
py_version = platform.python_version()
print(f"[*] Python Version: {py_version} ({sys.executable})")
major, minor, _ = platform.python_version_tuple()
if int(major) < 3 or (int(major) == 3 and int(minor) < 11):
    print("[-] ERROR: Python 3.11+ is required for production voice engine.")
    sys.exit(1)
print("[+] Python runtime check passed.")

# 2. Check Platform Compatibility & Stubs
from app.core import windows_compat
windows_compat.apply_platform_compatibility()
print("[+] Platform compatibility bootstrap active.")

# 3. Check Settings & Masked Secrets
from app.config.settings import get_settings
settings = get_settings()
summary = settings.get_safe_summary()
print(f"[+] Loaded Configuration: {summary}")

# 4. Verify Core Framework Imports
try:
    import livekit.agents as agents
    print(f"[+] LiveKit Agents Framework v{agents.__version__} loaded.")
except Exception as e:
    print(f"[-] ERROR: Failed to import livekit-agents: {e}")
    sys.exit(1)

# 5. Check Provider Factory
from app.providers.factory import ProviderFactory
from app.core.models import TargetLanguage
stt, llm, tts = ProviderFactory.create_provider_suite(settings, TargetLanguage.ENGLISH)
print(f"[+] Provider Suite Instantiated: STT={stt.name}, LLM={llm.name}, TTS={tts.name}")

print("=" * 60)
print("[SUCCESS] All system prerequisites verified. Ready for operation.")
print("=" * 60)

