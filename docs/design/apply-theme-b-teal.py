# B안(틸 + 피치)으로 바꾸는 스크립트. 저장소 맨 위 폴더에서: python3 docs/design/apply-theme-b-teal.py
# 왜 파일로 남겨두나: A/B 비교 후 B가 뽑히면 손으로 고치지 않고 한 번에 같은 결과를 내려고.
M=[('#001A4B','#0A3640'),('#04326D','#0F4C5C'),('rgba(4,50,109','rgba(15,76,92'),('rgba(4, 50, 109','rgba(15, 76, 92'),
   ('rgba(178,190,214','rgba(247,215,184'),('#B2BED6','#F7D7B8'),('#E6EBF4','#FBEEE2'),('#D9E0EC','#F2E8DD'),('#E2E7F1','#F6EDE3'),
   ('#CFD7E6','#EBDDCE'),('#D2DAE9','#EEE2D5'),('#EEF1F7','#FBF6F0'),('#8E9DC0','#9FBBC1'),('#55688F','#5E7378'),('#2B4C8C','#2A6B7A'),
   ('rgba(0,26,75','rgba(10,54,64'),('#F6E8EB','#FBE3E5')]
for f in ['index.html','features.js','manifest.json']:
    s=open(f).read()
    for a,b in M: s=s.replace(a,b)
    open(f,'w').write(s)
print('B안 적용 완료')
