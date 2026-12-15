# vendor/bg-removal.js

관리자 "배경 지우기(누끼)" 버튼에 쓰는 브라우저용 배경 제거 라이브러리를 한 파일로 묶은 것입니다.

- 원본: `@imgly/background-removal` 1.7.0 (https://github.com/imgly/background-removal-js)
- 라이선스: AGPL-3.0 (이 저장소는 공개되어 있어 소스를 함께 제공합니다)
- 만든 방법: `export { removeBackground, preload } from '@imgly/background-removal'` 을 esbuild로 `--bundle --format=esm --minify` 
- AI 모델과 wasm 파일은 처음 누를 때 IMG.LY CDN(staticimgly.com)에서 받아 브라우저에 저장합니다. 사진은 서버로 보내지 않고 관리자 브라우저 안에서 처리됩니다.
