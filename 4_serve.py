"""
Step 4 — Serve the fine-tuned model as a local OpenAI-compatible API.
Run: python 4_serve.py

Exposes POST http://localhost:8001/v1/chat/completions
Same JSON shape as Groq/OpenAI so FreeAIService can call it with zero changes.

On first run, if the model is not cached locally it is downloaded
automatically from Hugging Face Hub (~125MB LoRA + base model download).
Subsequent runs use the cached copy — no re-download.
"""

import os
import json
import torch
import uvicorn
from pathlib import Path
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import Optional
from transformers import AutoModelForCausalLM, AutoTokenizer, pipeline, BitsAndBytesConfig
from peft import PeftModel
from huggingface_hub import snapshot_download

# ── Config ─────────────────────────────────────────────────────────────────────
HF_REPO_ID  = "ANKARA-10/sensei-resume-qwen-qlora"   # LoRA adapter on HuggingFace Hub
BASE_MODEL  = "Qwen/Qwen2.5-3B-Instruct"             # Base model (already on HuggingFace)
CACHE_DIR   = os.path.join(Path.home(), ".cache", "sensei-ai", "resume-model")
PORT        = 8001
MAX_TOKENS  = 2000

# ── Auto-download LoRA if not cached ───────────────────────────────────────────
def get_local_model_dir() -> str:
    """
    Returns path to the LoRA adapter directory.
    Downloads from HuggingFace Hub on first run, uses cache after that.
    """
    marker = os.path.join(CACHE_DIR, "adapter_model.safetensors")

    if os.path.exists(marker):
        print(f"Using cached model at {CACHE_DIR}")
        return CACHE_DIR

    print(f"Downloading LoRA adapter from {HF_REPO_ID} ...")
    print("(~125MB — one-time download, cached for future runs)")
    snapshot_download(
        repo_id=HF_REPO_ID,
        local_dir=CACHE_DIR,
        local_dir_use_symlinks=False,
    )
    print(f"Downloaded to {CACHE_DIR}")
    return CACHE_DIR


# ── Load model ─────────────────────────────────────────────────────────────────
print("=" * 55)
print("  Sensei.AI — Resume Generation Model Server")
print("=" * 55)

LORA_DIR = get_local_model_dir()

# Read base model id from training_meta if present (overrides default)
meta_path = os.path.join(LORA_DIR, "training_meta.json")
if os.path.exists(meta_path):
    with open(meta_path) as f:
        meta = json.load(f)
    BASE_MODEL = meta.get("base_model", BASE_MODEL)

print(f"Base model : {BASE_MODEL}")
print(f"LoRA       : {LORA_DIR}")

has_gpu = torch.cuda.is_available()
print(f"Device     : {'GPU — ' + torch.cuda.get_device_name(0) if has_gpu else 'CPU (slow)'}")

if has_gpu:
    bnb_config = BitsAndBytesConfig(
        load_in_4bit=True,
        bnb_4bit_quant_type="nf4",
        bnb_4bit_compute_dtype=torch.bfloat16,
        bnb_4bit_use_double_quant=True,
    )
    base_model = AutoModelForCausalLM.from_pretrained(
        BASE_MODEL,
        quantization_config=bnb_config,
        device_map="auto",
        trust_remote_code=True,
    )
else:
    # CPU fallback — slower but works on any laptop for demo purposes
    base_model = AutoModelForCausalLM.from_pretrained(
        BASE_MODEL,
        device_map="cpu",
        torch_dtype=torch.float32,
        trust_remote_code=True,
    )

tokenizer = AutoTokenizer.from_pretrained(LORA_DIR, trust_remote_code=True)
if tokenizer.pad_token is None:
    tokenizer.pad_token = tokenizer.eos_token

model = PeftModel.from_pretrained(base_model, LORA_DIR)
model.eval()

pipe = pipeline(
    "text-generation",
    model=model,
    tokenizer=tokenizer,
    torch_dtype=torch.bfloat16 if has_gpu else torch.float32,
    device_map="auto" if has_gpu else "cpu",
)

print(f"\nModel ready. Serving on http://0.0.0.0:{PORT}")
print(f"Health check: http://localhost:{PORT}/health\n")

# ── FastAPI app ────────────────────────────────────────────────────────────────
app = FastAPI(title="Sensei Resume LLM", version="1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],   # Allow any Next.js origin (laptop, PC, ngrok)
    allow_methods=["POST", "GET"],
    allow_headers=["*"],
)


class Message(BaseModel):
    role: str
    content: str


class CompletionRequest(BaseModel):
    messages: list[Message]
    temperature: Optional[float] = 0.7
    max_tokens: Optional[int] = MAX_TOKENS
    stream: Optional[bool] = False


@app.post("/v1/chat/completions")
async def chat_completions(req: CompletionRequest):
    try:
        messages = [{"role": m.role, "content": m.content} for m in req.messages]

        outputs = pipe(
            messages,
            max_new_tokens=min(req.max_tokens or MAX_TOKENS, MAX_TOKENS),
            temperature=req.temperature or 0.7,
            do_sample=True,
            pad_token_id=tokenizer.eos_token_id,
        )

        reply = outputs[0]["generated_text"]
        if isinstance(reply, list):
            assistant_msgs = [m for m in reply if m.get("role") == "assistant"]
            text = assistant_msgs[-1]["content"] if assistant_msgs else ""
        else:
            text = str(reply)

        return {
            "id": "local-resume-gen",
            "object": "chat.completion",
            "model": "sensei-resume-qwen-qlora",
            "choices": [
                {
                    "index": 0,
                    "message": {"role": "assistant", "content": text},
                    "finish_reason": "stop",
                }
            ],
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/health")
async def health():
    device = str(next(model.parameters()).device)
    return {
        "status": "ok",
        "model": "sensei-resume-qwen-qlora",
        "base_model": BASE_MODEL,
        "device": device,
        "gpu": has_gpu,
    }


if __name__ == "__main__":
    uvicorn.run(app, host="0.0.0.0", port=PORT)
