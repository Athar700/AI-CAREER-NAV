"""
Upload the fine-tuned LoRA adapter to Hugging Face Hub.
Run ONCE from your PC:  python upload_to_hub.py

After this runs, anyone who clones the project and runs 4_serve.py
will automatically download the model — no GPU transfer, no USB drives.

Uploads only the LoRA adapter (~114MB) + tokenizer (~11MB).
The base model (Qwen2.5-3B) stays on HuggingFace — downloaded separately at runtime.
"""

import os
from pathlib import Path
from huggingface_hub import HfApi, create_repo

# ── Config ────────────────────────────────────────────────────────────────────
HF_TOKEN   = os.environ.get("HF_TOKEN", "")   # set HF_TOKEN env var before running
REPO_ID    = "ANKARA-10/sensei-resume-qwen-qlora"
LOCAL_DIR  = "C:/Users/INTEL/Downloads/AI/resume-qwen-qlora-final"
PRIVATE    = False   # Public = anyone can use it without a token

# ── Upload ────────────────────────────────────────────────────────────────────
api = HfApi(token=HF_TOKEN)

print(f"Creating repo: {REPO_ID}")
create_repo(
    repo_id=REPO_ID,
    repo_type="model",
    private=PRIVATE,
    exist_ok=True,
    token=HF_TOKEN,
)

print(f"Uploading files from {LOCAL_DIR} ...")
api.upload_folder(
    folder_path=LOCAL_DIR,
    repo_id=REPO_ID,
    repo_type="model",
    commit_message="Upload Sensei.AI fine-tuned resume LoRA adapter (Qwen2.5-3B)",
)

print(f"\nDone! Model live at: https://huggingface.co/{REPO_ID}")
print(f"Set in 4_serve.py:  HF_REPO_ID = '{REPO_ID}'")
