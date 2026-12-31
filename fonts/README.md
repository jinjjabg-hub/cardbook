# 페이퍼로지(Paperlogy) 글꼴

카드북 화면의 기본 글꼴입니다(2026-12 디자인 규칙).

- 라이선스: SIL 오픈 폰트 라이선스(OFL) 1.1 — 전문은 같은 폴더의 `OFL.txt`
  - 상업적 사용·웹사이트 임베딩·수정·재배포 가능, **글꼴 파일 단독 판매는 금지**
  - 라이선스 확인: 눈누(noonnu.cc) 페이퍼로지 페이지의 라이선스 본문·요약표(2026-12-02 확인)
- 저작권자: 눈누 페이퍼로지 페이지 상단의 제작자 표기를 따른다
- 원본 파일: https://github.com/projectnoonnu/2408-3 (눈누 배포본)
- 넣은 굵기: 4Regular(400) · 5Medium(500) · 7Bold(700) · 8ExtraBold(800), 각 약 160KB
  - 600은 브라우저가 가까운 700으로 그린다. 굵기를 더 넣으면 index.html의 @font-face에도 추가
- 왜 저장소에 직접 두나: 외부 글꼴 서버가 느리거나 막혀도 앱 글꼴이 바뀌지 않게

# 아이콘 글꼴(Material Symbols Outlined)

화면의 아이콘(저장·전화·연락처 등)은 이모지 대신 이 글꼴을 쓴다. `<span class="ms">save</span>`처럼 이름을 넣으면 그림이 나온다.

- 라이선스: Apache License 2.0 (Google, https://github.com/google/material-design-icons) — 상업적 사용·재배포 가능
- 파일: `material-symbols-cardbook.woff2` (약 22KB) — 쓰는 아이콘만 담은 부분 파일. 굵기(300~600)·채움(0~1)을 바꿀 수 있는 형태라 설정의 '아이콘 스타일'이 동작한다
- 담긴 아이콘(55개): add,alarm,arrow_back,auto_awesome,bar_chart,burst_mode,call,campaign,chat,check,check_circle,chevron_right,close,contact_phone,contacts,credit_card,crop,delete,download,edit,edit_note,error,expand_more,folder_open,group,handshake,home,id_card,image,install_mobile,ios_share,link,list_alt,location_on,logout,movie,palette,photo_camera,push_pin,qr_code_2,radio_button_checked,redeem,refresh,save,search,sell,settings,smart_toy,smartphone,star,style,swap_vert,videocam,warning,waving_hand
- **새 아이콘을 쓰려면** 위 목록에 이름을 더해(알파벳 순) 아래 주소의 CSS에 나오는 woff2를 받아 이 파일을 바꾼다. 목록에 없는 이름은 글자로 보인다.
  `https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:opsz,wght,FILL,GRAD@24,300..600,0..1,0&icon_names=<목록>&display=block`
  아이콘 이름 찾기: https://fonts.google.com/icons
