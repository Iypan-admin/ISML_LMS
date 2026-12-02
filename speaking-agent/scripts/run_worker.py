"""
Launcher script for the ISML Speaking Agent Worker.
"""

import os
import sys

# Ensure speaking-agent directory is on python path
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from app.main import main

if __name__ == "__main__":
    main()

