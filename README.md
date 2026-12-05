# Linked Tag Fix

Встроенный `editor.linkedEditing` рвёт связь пары тегов, если у тега есть атрибуты и имя стёрто целиком:
`<div class="a"></div>` → стереть `div` → `< class="a"></>` → набрать `span` → закрывающий остаётся `</>`.

Расширение держит связь в этом состоянии. Работает поверх встроенных провайдеров (HTML, JSX/TSX и любые другие языки с linked editing).

Требуется `"editor.linkedEditing": true`.

## Установка

Скачать `.vsix` из [Releases](https://github.com/Chifer123536/linked-tag-fix/releases), затем:

```
code --install-extension linked-tag-fix-1.0.0.vsix
```

## Разработка

```
npm install
npm test      # e2e в настоящем VS Code: прогон без расширения и с ним
npm run package
```
