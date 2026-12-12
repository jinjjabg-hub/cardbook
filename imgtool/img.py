#!/usr/bin/env python3
"""터미널 한 줄 이미지 생성기 (GPT / Gemini)

사용 예:
  python img.py "BNI 파이오니어 챕터 카드뉴스, 제목 '함께 성장'" --engine both --ratio 4:5
"""
import argparse
import base64
import csv
import io
import os
import sys
import time
from datetime import datetime
from pathlib import Path

BASE = Path(__file__).resolve().parent
IMG_DIR = BASE / "images"
LOG = BASE / "log.csv"

try:
    from dotenv import load_dotenv
    load_dotenv(BASE / ".env")
except ImportError:
    pass

# 모델명은 2026-12 기준 공식 SDK(openai 3.67 / google-genai 3.9)에서 확인한 값.
# 바뀌면 코드 수정 없이 .env의 OPENAI_IMAGE_MODEL / GEMINI_IMAGE_MODEL 로 교체.
GPT_MODEL = os.getenv("OPENAI_IMAGE_MODEL", "gpt-image-2")
GEMINI_MODEL = os.getenv("GEMINI_IMAGE_MODEL", "gemini-nano-banana-2.1")

# 비율 → (GPT 크기, Gemini 비율). 카드뉴스 4:5, 썸네일 16:9, 스토리 9:16
RATIOS = {
    "1:1": ("1024x1024", "1:1"),
    "4:5": ("1024x1280", "4:5"),
    "9:16": ("864x1536", "9:16"),
    "16:9": ("1536x864", "16:9"),
    "3:2": ("1536x1024", "3:2"),
    "2:3": ("1024x1536", "2:3"),
}

# 장당 예상 단가(USD, 1K 기준, 2026-12 웹 조사값 — 공식 가격표로 재확인 권장)
EST_COST = {
    ("gpt", "low"): 0.006, ("gpt", "medium"): 0.053, ("gpt", "high"): 0.211,
    ("gemini", None): 0.0336,
}

LOG_FIELDS = ["일시", "엔진", "모델", "비율", "품질", "프롬프트", "파일", "결과",
              "소요초", "예상비용USD", "오류", "점수(직접입력)"]


class FriendlyError(Exception):
    """사용자에게 그대로 보여줄 한글 메시지"""


# ---------------- 엔진 ----------------
def gen_gpt(prompt, ratio, quality):
    key = os.getenv("OPENAI_API_KEY")
    if not key:
        raise FriendlyError("OpenAI 키가 없습니다. .env 파일에 OPENAI_API_KEY=... 를 넣어주세요.")
    import openai
    client = openai.OpenAI(api_key=key)
    try:
        r = client.images.generate(
            model=GPT_MODEL, prompt=prompt, size=RATIOS[ratio][0],
            quality=quality, n=1, output_format="png",
        )
    except openai.AuthenticationError:
        raise FriendlyError("OpenAI 키가 틀렸거나 만료됐습니다. 키를 다시 확인해주세요.")
    except openai.PermissionDeniedError as e:
        raise FriendlyError("OpenAI 권한이 없습니다. 이미지 모델은 '조직 인증(Verify Organization)'이 "
                            f"필요할 수 있어요. (상세: {_short(e)})")
    except openai.RateLimitError as e:
        if "quota" in str(e).lower() or "billing" in str(e).lower():
            raise FriendlyError("OpenAI 잔액(크레딧)이 부족합니다. 결제 페이지에서 충전해주세요.")
        raise FriendlyError("OpenAI 요청 한도 초과입니다. 1분 정도 후 다시 시도해주세요.")
    except openai.BadRequestError as e:
        msg = str(e).lower()
        if "safety" in msg or "moderation" in msg:
            raise FriendlyError("OpenAI 안전 정책에 걸렸습니다. 프롬프트 표현을 바꿔보세요.")
        if "model" in msg and ("not exist" in msg or "not found" in msg):
            raise FriendlyError(f"OpenAI 모델 '{GPT_MODEL}'을 쓸 수 없습니다. .env의 OPENAI_IMAGE_MODEL을 확인하세요.")
        raise FriendlyError(f"OpenAI 요청이 거부됐습니다: {_short(e)}")
    except openai.APIConnectionError:
        raise FriendlyError("OpenAI 서버에 연결하지 못했습니다. 인터넷 연결을 확인해주세요.")
    except openai.APIStatusError as e:
        raise FriendlyError(f"OpenAI 서버 오류({e.status_code})입니다. 잠시 후 다시 시도해주세요.")
    return base64.b64decode(r.data[0].b64_json)


def gen_gemini(prompt, ratio, quality):
    key = os.getenv("GEMINI_API_KEY")
    if not key:
        raise FriendlyError("Gemini 키가 없습니다. .env 파일에 GEMINI_API_KEY=... 를 넣어주세요.")
    from google import genai
    from google.genai import errors, types
    client = genai.Client(api_key=key)
    try:
        r = client.models.generate_content(
            model=GEMINI_MODEL, contents=prompt,
            config=types.GenerateContentConfig(
                response_modalities=["IMAGE"],
                image_config=types.ImageConfig(aspect_ratio=RATIOS[ratio][1]),
            ),
        )
    except errors.APIError as e:
        code, msg = getattr(e, "code", None), str(e).lower()
        if code in (401, 403) or "api key" in msg or "api_key" in msg:
            raise FriendlyError("Gemini 키가 틀렸거나 권한이 없습니다. 키와 결제(유료 등급) 설정을 확인해주세요.")
        if code == 429:
            raise FriendlyError("Gemini 사용 한도 초과입니다. 잠시 후 다시 하거나, 결제 등록 여부를 확인해주세요. "
                                "(이미지 생성은 무료 등급이 없을 수 있습니다)")
        if code == 404:
            raise FriendlyError(f"Gemini 모델 '{GEMINI_MODEL}'을 찾을 수 없습니다. .env의 GEMINI_IMAGE_MODEL을 확인하세요.")
        if code == 400:
            raise FriendlyError(f"Gemini 요청이 거부됐습니다: {_short(e)}")
        raise FriendlyError(f"Gemini 서버 오류({code})입니다. 잠시 후 다시 시도해주세요.")
    except Exception as e:  # 네트워크 등
        raise FriendlyError(f"Gemini 서버에 연결하지 못했습니다. 인터넷 연결을 확인해주세요. ({_short(e)})")

    for cand in r.candidates or []:
        for part in (cand.content.parts if cand.content else None) or []:
            if part.inline_data and part.inline_data.data:
                return part.inline_data.data
    reason = r.candidates[0].finish_reason if r.candidates else getattr(r, "prompt_feedback", "")
    raise FriendlyError(f"Gemini가 이미지를 주지 않았습니다(안전 정책 등). 프롬프트를 바꿔보세요. (사유: {reason})")


ENGINES = {"gpt": (gen_gpt, lambda: GPT_MODEL), "gemini": (gen_gemini, lambda: GEMINI_MODEL)}


# ---------------- 저장/기록 ----------------
def _short(e, n=160):
    s = str(e).replace("\n", " ")
    return s[:n] + ("…" if len(s) > n else "")


def save_png(data, path):
    from PIL import Image
    Image.open(io.BytesIO(data)).save(path, "PNG")  # jpeg로 와도 png로 통일


def write_log(row):
    new = not LOG.exists()
    with open(LOG, "a", newline="", encoding="utf-8-sig") as f:  # 엑셀에서 한글 안 깨지게
        w = csv.DictWriter(f, fieldnames=LOG_FIELDS)
        if new:
            w.writeheader()
        w.writerow(row)


def side_by_side(paths, out):
    from PIL import Image, ImageDraw
    ims = [Image.open(p).convert("RGB") for p in paths]
    h = max(i.height for i in ims)
    ims = [i.resize((int(i.width * h / i.height), h)) for i in ims]
    canvas = Image.new("RGB", (sum(i.width for i in ims) + 20 * (len(ims) - 1), h + 40), "white")
    x, d = 0, ImageDraw.Draw(canvas)
    for p, i in zip(paths, ims):
        canvas.paste(i, (x, 40))
        d.text((x + 10, 12), "GPT" if "_gpt" in Path(p).stem else "GEMINI", fill="black")
        x += i.width + 20
    canvas.save(out)


def run(engine, prompt, ratio, quality, stamp, tag):
    fn, model = ENGINES[engine]
    name = f"{stamp}_{engine}" + (f"_{tag}" if tag else "") + ".png"
    path = IMG_DIR / name
    t0 = time.time()
    row = {"일시": datetime.now().strftime("%Y-%m-%d %H:%M:%S"), "엔진": engine, "모델": model(),
           "비율": ratio, "품질": quality if engine == "gpt" else "-", "프롬프트": prompt,
           "파일": "", "결과": "실패", "소요초": "", "예상비용USD": 0, "오류": "", "점수(직접입력)": ""}
    try:
        data = fn(prompt, ratio, quality)
        save_png(data, path)
        row.update(파일=f"images/{name}", 결과="성공",
                   예상비용USD=EST_COST.get((engine, quality if engine == "gpt" else None), ""))
        print(f"✅ {engine.upper()} 완료 → {path}")
        return path
    except FriendlyError as e:
        row["오류"] = str(e)
        print(f"❌ {engine.upper()}: {e}")
    except Exception as e:
        row["오류"] = _short(e)
        print(f"❌ {engine.upper()}: 예상하지 못한 오류입니다 → {_short(e)}")
    finally:
        row["소요초"] = round(time.time() - t0, 1)
        write_log(row)
    return None


def main():
    p = argparse.ArgumentParser(description="GPT / Gemini 이미지 생성기")
    p.add_argument("prompt", help="만들 이미지 설명 (따옴표로 감싸기)")
    p.add_argument("--engine", choices=["gpt", "gemini", "both"], default="gemini")
    p.add_argument("--out", default="", help="파일명 뒤에 붙일 이름 (예: 카드뉴스1)")
    p.add_argument("--ratio", choices=list(RATIOS), default="1:1",
                   help="1:1 정사각 / 4:5 카드뉴스 / 16:9 썸네일 / 9:16 스토리")
    p.add_argument("--quality", choices=["low", "medium", "high"], default="medium", help="GPT 전용")
    a = p.parse_args()

    IMG_DIR.mkdir(exist_ok=True)
    stamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    tag = "".join(c for c in a.out if c not in '\\/:*?"<>|').strip().replace(" ", "-")
    engines = ["gpt", "gemini"] if a.engine == "both" else [a.engine]

    done = [x for x in (run(e, a.prompt, a.ratio, a.quality, stamp, tag) for e in engines) if x]
    if len(done) == 2:
        cmp_path = IMG_DIR / (f"{stamp}_비교" + (f"_{tag}" if tag else "") + ".png")
        side_by_side(done, cmp_path)
        print(f"🆚 나란히 비교 이미지 → {cmp_path}")
    sys.exit(0 if len(done) == len(engines) else 1)


if __name__ == "__main__":
    main()
