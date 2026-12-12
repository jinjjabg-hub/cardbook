# imgtool — 터미널 한 줄 이미지 생성 (GPT / Gemini)

```bash
pip install -r requirements.txt          # 최초 1회
cp .env.example .env                     # 키 입력
python img.py "프롬프트" --engine gpt|gemini|both --ratio 4:5 --out 카드뉴스1
```

- 결과: `images/날짜_시간_엔진[_이름].png`, both면 `_비교.png` 추가
- 기록: `log.csv` (엑셀로 열기, `점수` 칸에 직접 1~5점 입력 → 잘 먹힌 프롬프트 분석용)
- 비율: 1:1 / 4:5(카드뉴스) / 16:9(썸네일) / 9:16(스토리) / 3:2 / 2:3
- 기본 모델: gpt-image-2, gemini-nano-banana-2.1 (`.env`에서 변경 가능)
