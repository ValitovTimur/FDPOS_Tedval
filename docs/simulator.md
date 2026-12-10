# Стенд проверки Function

Стенд запускает автономный симулятор DPOS350P в отдельном headless-браузере. Сценарий загружает указанный ISO через **Open ISO…**, проверяет имя и CRC32 файла, отсутствие модуля PC BIN и открытие слоя Function касанием экрана. В PNG попадает буфер LCD размером 1022 × 600. Все пути ниже отсчитываются от корня проекта.

## Запустить на этой машине

```powershell
$node = '.\local\tools\simulator\node\node.exe'
& $node tools/capture-function.cjs build/stock/DPOS350P.iso build/checks/rebuilt-function.png
& $node tools/capture-function.cjs build/math/FDPOS_Tedval_v0.1.0.iso build/checks/math-function.png --check-math
```

Первая команда снимает штатное меню. Вторая сохраняет начальный кадр с Math OFF, затем проверяет независимые зоны нажатия. При несовпадении ожидаемого цвета переключателя, содержимого панели или набора открытых слоёв сценарий завершает процесс с кодом ошибки.

Для ручной проверки откройте `local/simulator/DPOS350P-JS-0.7.23-R21.html` в браузере, нажмите **Open ISO…**, выберите образ из `build/math/`, затем коснитесь **Function** на экране прибора. При открытии HTML первым запускается встроенный образ R21, поэтому проверьте имя внешнего ISO под экраном.

Дополнительные кадры для нужной последовательности касаний можно получить координатами в пикселях LCD. Первое нажатие в примере открывает подменю при OFF, второе выбирает CH2 − CH1. PNG каждого шага сохраняется рядом с первым кадром.

```powershell
& $node tools/capture-function.cjs build/math/FDPOS_Tedval_v0.1.0.iso build/checks/sequence.png 505,260 860,294
```

## Из чего собран стенд

| Файлы в проекте | Назначение и происхождение |
| --- | --- |
| `local/simulator/DPOS350P-JS-0.7.23-R21.html` | Эмулятор прибора и модель дисплея из архива R21. Его происхождение, имя архива и хеш указаны в [реестре материалов](resources.md) |
| `local/downloads/simulator/node-v24.22.3-win-x64.exe` → `local/tools/simulator/node/node.exe` | Node.js 24.22.3 x64 выполняет сценарий. SHA-256 исходного EXE и рабочей копии — `86fc4785327db5f5c7558dc6156c543b433c313e813a222e088086222ab4afa6`. [Скачать EXE](https://nodejs.org/dist/v24.22.3/win-x64/node.exe) · [Суммы издателя](https://nodejs.org/dist/v24.22.3/SHASUMS256.txt) |
| `local/downloads/simulator/playwright-core-1.62.1.tgz` → `local/tools/simulator/playwright-core/` | Playwright 1.62.1 открывает HTML, загружает выбранный файл и отправляет касания. SHA-512 из метаданных npm закреплён в установочном сценарии. [Скачать TGZ](https://registry.npmjs.org/playwright-core/-/playwright-core-1.62.1.tgz) · [Запись реестра](https://registry.npmjs.org/playwright-core/1.62.1) |
| `local/tools/simulator/edge/` | Проектная копия Microsoft Edge x64 158.0.4370.61. Взяты `msedge.exe` и одноимённая с версией папка из штатного каталога `Application`. SHA-256 запускаемого EXE — `a650903e4105d1524e5e71aa19a38879699a803e9393bb60be5a5238c5ed85bd`. Для новой машины возможен перенос всей этой папки. Поставка той же версии доступна у Microsoft, SHA-256 MSI — `e6f4cba7a03701b795195fc4b8b95fc9658f71cf421e1b01580dd6abe609c09e`. [Страница издателя](https://www.microsoft.com/edge/business/download) · [MSI этой версии](https://msedge.sf.dl.delivery.mp.microsoft.com/filestreamingservice/files/c59768fe-8477-4787-8fcb-db3a04d957d3/MicrosoftEdgeEnterpriseX64.msi) |
| [tools/setup-simulator.ps1](../tools/setup-simulator.ps1) | Подготовка локальных Node, Playwright и Edge. На Windows используются PowerShell и входящий в Windows `tar.exe` |
| [tools/capture-function.cjs](../tools/capture-function.cjs) | Захват кадра, проверка внешнего ISO и регрессия меню. Браузер создаёт отдельный временный профиль, HTTP(S)-запросы страницы блокируются |

Чтобы перенести готовый стенд без сети, скопируйте `local/simulator/` и `local/tools/simulator/` вместе с проектом и нужным ISO. Для восстановления комплектов Node и Playwright из клона выполните следующую команду. Если архивы уже есть в `local/downloads/simulator/`, сценарий проверит и использует их. При отсутствии архивов он скачает фиксированные версии по указанным ссылкам.

```powershell
.\tools\setup-simulator.ps1
```

Если нужная версия Edge уже находится в `local/tools/simulator/edge/`, сценарий использует её. Иначе он копирует браузер из стандартного каталога установленного Microsoft Edge соответствующей версии. В параметре `-EdgeApplication` можно передать сохранённую поставку, содержащую `msedge.exe` и каталог `158.0.4370.61`. Скрипт проверяет версию поставки по хешу EXE и наличию компонентов. Это позволяет восстановить стенд на машине с другой системной версией Edge, сохранив воспроизводимость.

## Результат проверки 10 декабря 2026 года

| Шаг | Что подтверждено |
| --- | --- |
| Пересобранный штатный ISO | CRC32 `0C65D29E`, экран Function совпал побайтово с кадром исходного ISO. SHA-256 PNG — `c0ed883710d5e9d3fdf27f6128522e055224bcfedb6e78df302fcde3edfec343`. [Штатный экран](evidence/stock-function.png) |
| Открытие Function в образе с Math | Строка Math между Color temperature и X-Y mode display. Исходное состояние OFF. Видны нижняя строка Spectrum analyzer и обе области нажатия Math. [Экран Math OFF](evidence/math-function.png) |
| Стрелка Math при OFF | Панель открылась с CH1 − CH2. Автотест проверяет, что ровно одна из трёх плиток синяя. [Исходный выбор](evidence/math-options.png) |
| Смена операций при OFF и ON | Касания всех трёх плиток меняют операцию независимо от тумблера. Повторный выбор активной плитки сохраняет её подсветку. [Обратная разность](evidence/math-options-ch2-minus-ch1.png) |
| Закрытие стрелкой и касанием вне меню | После закрытия площадь подменю сравнивается по пикселям с исходной осциллограммой. При повторном открытии сохраняется последний выбор |
| Соседние строки | Нижний переключатель включил X-Y при Math OFF. Ещё одно касание восстановило исходное меню. Касание Spectrum открыло штатный анализатор со слоями 38, 39 и 40 |

Образ на этом этапе реализует строку меню и выбор операции. Расчёт по отсчётам и отдельная трасса остаются в [очереди работ](../TODO.md). Прогон проверяет ARM-приложение на моделируемом дисплее. Испытания загрузки, измерений и быстродействия на физическом приборе проводятся отдельно.
