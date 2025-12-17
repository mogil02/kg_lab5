// Глобальные переменные состояния
let state = {
    brightness: 0,
    contrast: 0,
    saturation: 0,
    hue: 0,
    grayscale: false,
    negative: false,
    binarization: false,
    threshold: 127,
};
let scale_mode = false;
let first_hist = true;
let histS;
let originalImage = null;
let originalImageData = null;
let processedImageData = null;


// Элементы DOM
const originalCanvas = document.getElementById('originalCanvas');
const originalCtx = originalCanvas.getContext('2d');
const processedCanvas = document.getElementById('processedCanvas');
const processedCtx = processedCanvas.getContext('2d');
const histOrigCanvas = document.getElementById('histogramOrig');
const histOrigCtx = histOrigCanvas.getContext('2d');
const histProcCanvas = document.getElementById('histogramProc');
const histProcCtx = histProcCanvas.getContext('2d');

// Загрузка изображения
document.getElementById('imageUpload').addEventListener('change', function(e) {
    const file = e.target.files[0];
    if (!file) return;
    
    const reader = new FileReader();
    reader.onload = function(event) {
        const img = new Image();
        img.onload = function() {
            originalImage = img;
            
            // Установка размеров canvas
            const maxWidth = 800, maxHeight = 600;
            let width = img.width, height = img.height;
            
            if (width > maxWidth || height > maxHeight) {
                const ratio = Math.min(maxWidth / width, maxHeight / height);
                width = Math.floor(width * ratio);
                height = Math.floor(height * ratio);
            }
            
            // Устанавливаем размеры canvas
            originalCanvas.width = width;
            originalCanvas.height = height;
            processedCanvas.width = width;
            processedCanvas.height = height;
            histOrigCanvas.width = 400;
            histOrigCanvas.height = 200;
            histProcCanvas.width = 400;
            histProcCanvas.height = 200;
            
            // Отрисовка изображения
            originalCtx.drawImage(img, 0, 0, width, height);
            
            // Получение данных изображения
            originalImageData = originalCtx.getImageData(0, 0, width, height);
            
            // Применение фильтров
            resetAll();
            first_hist = true;
            applyAllFilters();
        };
        img.src = event.target.result;
    };
    reader.readAsDataURL(file);
});

// Применение всех фильтров
function applyAllFilters() {
    if (!originalImageData) return;
    
    // Создаем копию исходных данных
    processedImageData = new ImageData(
        new Uint8ClampedArray(originalImageData.data),
        originalImageData.width,
        originalImageData.height
    );
    
    let data = processedImageData.data;
    
    // Обработка всего изображения
    for (let i = 0; i < data.length; i += 4) {
        let pixel = applyFiltersToPixel(data[i], data[i + 1], data[i + 2]);
        data[i] = pixel[0];
        data[i + 1] = pixel[1];
        data[i + 2] = pixel[2];
    }
    
    // Отрисовка результата
    processedCtx.clearRect(0, 0, processedCanvas.width, processedCanvas.height);
    processedCtx.putImageData(processedImageData, 0, 0);
    
    // Обновление гистограмм
    drawHistogram(originalImageData, histOrigCtx, '#ff0000');
    drawHistogram(processedImageData, histProcCtx, '#0000ff');
}

// Применение фильтров к пикселю
function applyFiltersToPixel(r, g, b) {
    // 1. Контраст
    if (state.contrast !== 0) {
        const contrast = state.contrast / 100.0; // -1.0..1.0
        
        // Преобразуем в диапазон 0-1
        let r_norm = r / 255.0;
        let g_norm = g / 255.0;
        let b_norm = b / 255.0;
        
        
        let factor;
        if (contrast > 0) {
            factor = 1.0 / (1.0 - contrast);
        } else {
            factor = 1.0 + contrast;
            factor = Math.max(factor, 0.2);
        }
        
        r_norm = 0.5 + (r_norm - 0.5) * factor;
        g_norm = 0.5 + (g_norm - 0.5) * factor;
        b_norm = 0.5 + (b_norm - 0.5) * factor;
        
        // Ограничиваем и конвертируем обратно
        r = clamp(r_norm, 0.0, 1.0) * 255.0;
        g = clamp(g_norm, 0.0, 1.0) * 255.0;
        b = clamp(b_norm, 0.0, 1.0) * 255.0;
    }
    
    // 2. Яркость
    if (state.brightness !== 0) {
        r += state.brightness;
        g += state.brightness;
        b += state.brightness;
        
        r = clamp(r, 0, 255);
        g = clamp(g, 0, 255);
        b = clamp(b, 0, 255);
    }
    
    // 3. Насыщенность
    if (state.saturation !== 0) {
        let [h, s, v] = rgbToHsv(r, g, b);
        
        // Преобразуем насыщенность в коэффициент
        const satFactor = (state.saturation + 100) / 100.0;
        
        if (state.saturation > 0) {
            // Увеличение насыщенности
            s = s + (100 - s) * ((satFactor - 1.0) / 2.0);
        } else {
            // Уменьшение насыщенности
            s = s * satFactor;
        }
        
        s = clamp(s, 0, 100);
        [r, g, b] = hsvToRgb(h, s, v);
    }
    
    // 4. Оттенок
    if (state.hue !== 0) {
        let [h, s, v] = rgbToHsv(r, g, b);
        h = (h + state.hue + 360) % 360;
        [r, g, b] = hsvToRgb(h, s, v);
    }
    
    // 5. Оттенки серого
    if (state.grayscale) {
        const gray = 0.299 * r + 0.587 * g + 0.114 * b;
        r = gray;
        g = gray;
        b = gray;
    }
    
    // 6. Негатив
    if (state.negative) {
        r = 255 - r;
        g = 255 - g;
        b = 255 - b;
    }
    
    // 7. Бинаризация ЧБ
    if (state.binarization) {
        // Сначала переводим в яркость (оттенки серого)
        const gray = 0.299 * r + 0.587 * g + 0.114 * b;
        
        // Сравниваем с порогом
        const binaryValue = gray >= state.threshold ? 255 : 0;
        
        // Устанавливаем чёрное или белое
        r = binaryValue;
        g = binaryValue;
        b = binaryValue;
    }
    
    return [Math.round(r), Math.round(g), Math.round(b)];
}

// Вспомогательные функции цветовых преобразований
function rgbToHsv(r, g, b) {
    r /= 255;
    g /= 255;
    b /= 255;
    
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const delta = max - min;
    
    let h, s, v = max * 100;
    
    if (max === 0) {
        s = 0;
    } else {
        s = (delta / max) * 100;
    }
    
    if (delta === 0) {
        h = 0;
    } else {
        switch(max) {
            case r: h = ((g - b) / delta) % 6; break;
            case g: h = (b - r) / delta + 2; break;
            case b: h = (r - g) / delta + 4; break;
        }
        h *= 60;
        if (h < 0) h += 360;
    }
    
    return [h, s, v];
}

function hsvToRgb(h, s, v) {
    h /= 360; s /= 100; v /= 100;
    
    let r, g, b;
    
    const i = Math.floor(h * 6);
    const f = h * 6 - i;
    const p = v * (1 - s);
    const q = v * (1 - f * s);
    const t = v * (1 - (1 - f) * s);
    
    switch(i % 6) {
        case 0: [r, g, b] = [v, t, p]; break;
        case 1: [r, g, b] = [q, v, p]; break;
        case 2: [r, g, b] = [p, v, t]; break;
        case 3: [r, g, b] = [p, q, v]; break;
        case 4: [r, g, b] = [t, p, v]; break;
        case 5: [r, g, b] = [v, p, q]; break;
    }
    
    return [r * 255, g * 255, b * 255];
}

// Ограничение значения в диапазоне
function clamp(value, min, max) {
    return Math.max(min, Math.min(value, max));
}

// Построение гистограммы
function drawHistogram(imageData, ctx, color) {
    const width = ctx.canvas.width;
    const height = ctx.canvas.height;
    let max;

    // Очистка
    ctx.fillStyle = '#f0f0f0';
    ctx.fillRect(0, 0, width, height);
    
    // Подсчет гистограммы яркости
    const hist = new Array(256).fill(0);
    const data = imageData.data;
    
    for (let i = 0; i < data.length; i += 4) {
        const gray = Math.round(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]);
        hist[clamp(gray, 0, 255)]++;
    }
    if (first_hist) {
        histS = hist;
        first_hist = false;
    }
    // Нормализация в зависимости от режима мастабирования
    if (scale_mode) {
        max = Math.max(...hist);
    }
    else {
        max = Math.max(...histS);
    }

    // Отрисовка
    ctx.fillStyle = color;
    const barWidth = width / 256;
    
    for (let i = 0; i < 256; i++) {
        const barHeight = max > 0 ? (hist[i] / max) * height : 0;
        ctx.fillRect(i * barWidth, height - barHeight, Math.max(1, barWidth - 1), barHeight);
    }
}

function changeScaleMode() {
    if (scale_mode)
        scale_mode = false;
    else
        scale_mode = true;
    applyAllFilters();
}

// Обработчики управления
function updateControlValues() {
    document.getElementById('brightVal').textContent = state.brightness;
    document.getElementById('contrastVal').textContent = state.contrast;
    document.getElementById('satVal').textContent = state.saturation;
    document.getElementById('hueVal').textContent = state.hue;
    document.getElementById('thresholdVal').textContent = state.threshold;
}

document.getElementById('brightness').addEventListener('input', function(e) {
    state.brightness = parseInt(e.target.value);
    updateControlValues();
    applyAllFilters();
});

document.getElementById('contrast').addEventListener('input', function(e) {
    state.contrast = parseInt(e.target.value);
    updateControlValues();
    applyAllFilters();
});

document.getElementById('saturation').addEventListener('input', function(e) {
    state.saturation = parseInt(e.target.value);
    updateControlValues();
    applyAllFilters();
});

document.getElementById('hue').addEventListener('input', function(e) {
    state.hue = parseInt(e.target.value);
    updateControlValues();
    applyAllFilters();
});

document.getElementById('grayscale').addEventListener('change', function(e) {
    state.grayscale = e.target.checked;
    applyAllFilters();
});

document.getElementById('negative').addEventListener('change', function(e) {
    state.negative = e.target.checked;
    applyAllFilters();
});

document.getElementById('binarization').addEventListener('change', function(e) {
    state.binarization = e.target.checked;
    
    // Показать/скрыть слайдер порога
    const thresholdControl = document.getElementById('thresholdControl');
    thresholdControl.style.display = state.binarization ? 'block' : 'none';
    
    applyAllFilters();
});

document.getElementById('threshold').addEventListener('input', function(e) {
    state.threshold = parseInt(e.target.value);
    updateControlValues();
    applyAllFilters();
});

function saveImage() {
    if (!processedCanvas || processedCanvas.width === 0) {
        alert('Нет изображения для сохранения!');
        return;
    }
    
    const link = document.createElement('a');
    link.download = `result_${Date.now()}.png`;
    link.href = processedCanvas.toDataURL('image/png');
    link.click();
}

function resetAll() {
    // Сброс всех значений состояния
    state = {
        brightness: 0,
        contrast: 0,
        saturation: 0,
        hue: 0,
        grayscale: false,
        negative: false,
        binarization: false,
        threshold: 127
    };
    
    // Сброс UI элементов
    document.getElementById('brightness').value = 0;
    document.getElementById('contrast').value = 0;
    document.getElementById('saturation').value = 0;
    document.getElementById('hue').value = 0;
    document.getElementById('grayscale').checked = false;
    document.getElementById('negative').checked = false;
    document.getElementById('binarization').checked = false;
    document.getElementById('threshold').value = 127;
    
    // Скрыть слайдер порога
    document.getElementById('thresholdControl').style.display = 'none';
    
    // Обновление отображений значений
    updateControlValues();
    
    // Перерисовка
    if (originalImageData) {
        applyAllFilters();
    }
}

// Инициализация значений при загрузке
updateControlValues();