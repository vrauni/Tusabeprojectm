console.log('Visualizer Pro: main.js loaded');
import butterchurn from 'butterchurn';
import butterchurnPresets from 'butterchurn-presets';
import { FFmpeg } from '@ffmpeg/ffmpeg';
import { toBlobURL, fetchFile } from '@ffmpeg/util';
import { createClient } from '@supabase/supabase-js';

// Supabase Configuration
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
const supabase = createClient(supabaseUrl, supabaseAnonKey);
// CRITICAL: Force canvas position IMMEDIATELY
const canvas = document.getElementById('canvas');
if (canvas) {
    canvas.style.position = 'fixed';
    canvas.style.top = '0';
    canvas.style.left = '0';
    canvas.style.margin = '0';
    canvas.style.padding = '0';
    canvas.style.zIndex = '0';
}

// DOM Elements
// const canvas = document.getElementById('canvas'); // Already declared above
const audioFileInput = document.getElementById('audioFile');
const uploadBtn = document.getElementById('uploadBtn');
const playPauseBtn = document.getElementById('playPauseBtn');
const playPauseIcon = document.getElementById('playPauseIcon');
const nextBtn = document.getElementById('nextPreset');
const prevBtn = document.getElementById('prevPreset');
const presetSelect = document.getElementById('presetSelect');
const songNameLabel = document.getElementById('songName');
const playbackControls = document.getElementById('playbackControls');
const uiOverlay = document.getElementById('uiOverlay');
const fullscreenBtn = document.getElementById('fullscreenBtn');
const seekBar = document.getElementById('seekBar');
const currentTimeLabel = document.getElementById('currentTime');
const totalTimeLabel = document.getElementById('totalTime');
const recordBtn = document.getElementById('recordBtn');
const autoDownloadBtn = document.getElementById('autoDownloadBtn');
const offlineRenderBtn = document.getElementById('offlineRenderBtn');
const pythonRenderBtn = document.getElementById('pythonRenderBtn');
const supabaseRenderBtn = document.getElementById('supabaseRenderBtn');
const exportProjectBtn = document.getElementById('exportProjectBtn');
const recordingStatus = document.getElementById('recordingStatus');
const metadataOverlay = document.getElementById('metadataOverlay');
const albumArt = document.getElementById('albumArt');
const albumArtPlaceholder = document.getElementById('albumArtPlaceholder');
const metaTitle = document.getElementById('metaTitle');
const metaArtist = document.getElementById('metaArtist');

// Metadata Editor Elements
const metadataEditor = document.getElementById('metadataEditor');
const editTitle = document.getElementById('editTitle');
const editArtist = document.getElementById('editArtist');
const editCover = document.getElementById('editCover');
const coverPreviewImg = document.getElementById('coverPreviewImg');
const coverPreviewPlaceholder = document.getElementById('coverPreviewPlaceholder');
const saveMetadataBtn = document.getElementById('saveMetadata');
const lrcFileInput = document.getElementById('lrcFile');
const lyricsOverlay = document.getElementById('lyricsOverlay');
const lyricsStyleSelect = document.getElementById('lyricsStyle');
const lyricsFontSelect = document.getElementById('lyricsFont');
const lyricsSizeSlider = document.getElementById('lyricsSize');
const sizeValLabel = document.getElementById('sizeVal');
const glowSlider = document.getElementById('glowIntensity');
const glowValLabel = document.getElementById('glowVal');
const colorDots = document.querySelectorAll('.color-dot');
const editLyricsBtn = document.getElementById('editLyricsBtn');
const countdownOverlay = document.getElementById('countdownOverlay');
const countdownNumber = document.getElementById('countdownNumber');
const syncEditorModal = document.getElementById('syncEditorModal');
const openSyncEditorBtn = document.getElementById('openSyncEditor');
const closeSyncEditorBtn = document.getElementById('closeSyncEditor');
const saveSyncChangesBtn = document.getElementById('saveSyncChanges');
const lrcLinesList = document.getElementById('lrcLinesList');
const syncCurrentTimeLabel = document.getElementById('syncCurrentTime');
const globalOffsetInput = document.getElementById('globalOffsetInput');
const applyGlobalOffsetBtn = document.getElementById('applyGlobalOffset');
const autoSyncNextBtn = document.getElementById('autoSyncNext');

// State
let visualizer = null;
let audioContext = null;
let source = null;
let audioTag = new Audio();
let presets = butterchurnPresets.getPresets();
let presetKeys = Object.keys(presets);
let currentPresetIndex = Math.floor(Math.random() * presetKeys.length);
let uiTimeout = null;
let audioSetupComplete = false; // Track if audio is connected

// Recording State
let mediaRecorder = null;
let recordedChunks = [];
let isRecording = false;

// Offline Rendering State
let ffmpeg = null;
let isOfflineRendering = false;
let renderCancelled = false;

// Custom Metadata State
let customMetadata = {
    title: '',
    artist: '',
    coverUrl: '',
    lyricsStyle: 'minimal',
    lyricsFont: "'Outfit', sans-serif",
    fontSize: 65,
    glowIntensity: 25,
    primaryColor: '#ffffff'
};
let coverImage = null; // Store loaded cover image for canvas drawing
let songLyrics = []; // Array of {time, text} objects
let songLyricsOffset = 0; // LRC offset in milliseconds
let currentLyricText = '';
let isRenderLoopRunning = false;
let currentAudioFile = null; // Store the original file object

// Recording Elements & Quality Constants - OPTIMIZED FOR MAXIMUM QUALITY
const RECORDING_BITRATE = 100000000; // 100 Mbps for maximum quality without lag
const RECORDING_AUDIO_BITRATE = 320000; // 320 kbps for studio-quality audio
const RECORDING_WIDTH = 3840; // 4K UHD resolution
const RECORDING_HEIGHT = 2160; // 4K UHD resolution
const RECORDING_FPS = 60; // Smooth 60fps recording
const RECORDING_TIMESLICE = 1000; // Collect data every 1000ms for smoother encoding
const recordingCanvas = document.createElement('canvas');
const recordingCtx = recordingCanvas.getContext('2d', {
    alpha: false,
    desynchronized: true, // Better performance for high-res recording
    willReadFrequently: false
});

// Optimization: Offscreen Canvases for Caching
const metadataCanvas = document.createElement('canvas'); // Cache for static info (bg, cover, text)
const metadataCtx = metadataCanvas.getContext('2d', { alpha: true });
const lyricsCanvas = document.createElement('canvas'); // Cache for lyrics
const lyricsCtx = lyricsCanvas.getContext('2d', { alpha: true });

let isMetadataDirty = true;
let isLyricsDirty = true;

// Initialize cache sizes
metadataCanvas.width = RECORDING_WIDTH;
metadataCanvas.height = RECORDING_HEIGHT;
lyricsCanvas.width = RECORDING_WIDTH;
lyricsCanvas.height = RECORDING_HEIGHT;

// Sizing Logic
function resizeCanvas() {
    const pr = Math.max(2, window.devicePixelRatio || 1);
    const width = window.innerWidth;
    const height = window.innerHeight;

    canvas.width = width * pr;
    canvas.height = height * pr;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;

    // Force position to prevent any drift
    canvas.style.position = 'fixed';
    canvas.style.top = '0';
    canvas.style.left = '0';
    canvas.style.margin = '0';
    canvas.style.padding = '0';

    if (visualizer) {
        visualizer.setSizing(width * pr, height * pr);
    }
}

// Initialize
function initVisualizer() {
    if (!audioContext) {
        audioContext = new (window.AudioContext || window.webkitAudioContext)();
    }

    // Set initial size
    resizeCanvas();

    if (!visualizer) {
        const pr = Math.max(2, window.devicePixelRatio || 1);
        visualizer = butterchurn.createVisualizer(audioContext, canvas, {
            width: canvas.width,
            height: canvas.height,
            meshWidth: 64,
            meshHeight: 48,
            pixelRatio: pr
        });
    }

    // Load initial preset
    loadPreset(presetKeys[currentPresetIndex]);

    // Populate preset selector
    presetSelect.innerHTML = presetKeys
        .map((key, index) => `<option value="${index}">${key.split(' - ')[1] || key}</option>`)
        .join('');
    presetSelect.value = currentPresetIndex;

    // Start render loop only once
    if (!isRenderLoopRunning) {
        isRenderLoopRunning = true;
        const render = () => {
            // Always update visuals if audio is playing
            if (visualizer && !audioTag.paused) {
                visualizer.render();

                // If recording, composite visualizer and metadata onto recording canvas
                if (isRecording) {
                    compositeForRecording();
                }

                updateLyrics();
            } else if (visualizer) {
                // Keep updating lyrics even if paused (for seeking)
                updateLyrics();
            }
            requestAnimationFrame(render);
        };
        render();
    }
}

// Check for browser automation mode (Playwright/Puppeteer injection)
window.addEventListener('DOMContentLoaded', () => {
    // Check if we're in automation mode via global flags
    if (window.__AUTOPLAY__ && window.__PROJECT_DATA__) {
        console.log('🤖 Cloud Automation detected - auto-loading project');
        loadCloudProject(window.__PROJECT_DATA__);
    }
});

// Helper for cloud rendering engine
window.loadCloudProject = function (data) {
    if (!data) return;
    console.log('📦 Loading Cloud Project Data:', data);

    // Update metadata state
    customMetadata.title = data.title;
    customMetadata.artist = data.artist;
    customMetadata.coverUrl = data.coverUrl || '';

    // Load lyrics
    songLyrics = data.lyrics || [];
    songLyricsOffset = data.lyricsOffset || 0;

    // Select preset
    const presetIndex = presetKeys.indexOf(data.preset);
    if (presetIndex !== -1) {
        currentPresetIndex = presetIndex;
    }

    // Important: The actual audio file will be loaded separately in the cloud script
    // Or we might use the remote audio URL directly
    if (data.audioUrl) {
        // Construct the full URL from your Supabase Storage bucket
        const fullAudioUrl = `${supabaseUrl}/storage/v1/object/public/audio-uploads/${data.audioUrl}`;
        audioTag.src = fullAudioUrl;
        audioTag.load();
    }

    // Update local UI (just in case)
    metaTitle.textContent = data.title;
    metaArtist.textContent = data.artist;
    isMetadataDirty = true;
};


// Function to composite visualizer and metadata for recording
function compositeForRecording() {
    // Ensure recording canvas is high resolution
    if (recordingCanvas.width !== RECORDING_WIDTH || recordingCanvas.height !== RECORDING_HEIGHT) {
        recordingCanvas.width = RECORDING_WIDTH;
        recordingCanvas.height = RECORDING_HEIGHT;
    }

    // Use high quality smoothing
    recordingCtx.imageSmoothingEnabled = true;
    recordingCtx.imageSmoothingQuality = 'high';

    // Clear with black for better quality
    recordingCtx.fillStyle = '#000000';
    recordingCtx.fillRect(0, 0, RECORDING_WIDTH, RECORDING_HEIGHT);

    // Draw visualizer (stretch/fit to recording resolution)
    recordingCtx.drawImage(canvas, 0, 0, RECORDING_WIDTH, RECORDING_HEIGHT);

    // Draw cached metadata
    if (isMetadataDirty) {
        updateMetadataCache();
        isMetadataDirty = false;
    }
    recordingCtx.drawImage(metadataCanvas, 0, 0);

    // Draw cached lyrics
    if (isLyricsDirty) {
        updateLyricsCache();
        isLyricsDirty = false;
    }
    recordingCtx.drawImage(lyricsCanvas, 0, 0);
}

// Function to update the static metadata cache
function updateMetadataCache() {
    const ctx = metadataCtx;
    const w = RECORDING_WIDTH;
    const h = RECORDING_HEIGHT;

    // Clear previous
    ctx.clearRect(0, 0, w, h);

    // Scale padding and sizes based on resolution
    const scale = w / 1920;

    // Position metadata in bottom-left corner
    const padding = 60 * scale;
    const coverSize = 120 * scale;
    const startX = padding;
    const startY = h - padding - coverSize;

    // Draw semi-transparent background
    ctx.fillStyle = 'rgba(0, 0, 0, 0.7)';
    const bgWidth = 500 * scale;
    const bgHeight = coverSize + (20 * scale);

    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.8)';
    ctx.shadowBlur = 20 * scale;
    ctx.fillRect(startX - (10 * scale), startY - (10 * scale), bgWidth, bgHeight);
    ctx.restore();

    // Draw cover image or placeholder
    if (coverImage) {
        ctx.drawImage(coverImage, startX, startY, coverSize, coverSize);
    } else {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
        ctx.fillRect(startX, startY, coverSize, coverSize);
        ctx.font = `${Math.round(48 * scale)}px Arial`;
        ctx.fillStyle = 'rgba(255, 255, 255, 0.3)';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('🎵', startX + coverSize / 2, startY + coverSize / 2);
    }

    // Draw title
    ctx.font = `bold ${Math.round(28 * scale)}px Outfit, sans-serif`;
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    const textX = startX + coverSize + (20 * scale);
    ctx.fillText(customMetadata.title || 'Sin título', textX, startY + (20 * scale));

    // Draw artist
    ctx.font = `${Math.round(18 * scale)}px Outfit, sans-serif`;
    ctx.fillStyle = '#ffd700';
    ctx.fillText(customMetadata.artist || 'Artista desconocido', textX, startY + (55 * scale));
}

// Function to update the lyrics cache
function updateLyricsCache() {
    const ctx = lyricsCtx;
    const w = RECORDING_WIDTH;
    const h = RECORDING_HEIGHT;

    // Clear previous
    ctx.clearRect(0, 0, w, h);

    // Only draw if there are lyrics
    if (!currentLyricText) return;

    // Scale padding and sizes based on resolution
    const scale = w / 1920;

    ctx.save();
    const fontName = customMetadata.lyricsFont || "'Outfit', sans-serif";
    const baseSize = customMetadata.fontSize || 65;
    ctx.font = `bold ${Math.round(baseSize * scale)}px ${fontName}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Wrap text if too long for the canvas
    const maxWidth = w * 0.9;
    const words = currentLyricText.split(' ');
    let line = '';
    let lines = [];

    for (let n = 0; n < words.length; n++) {
        let testLine = line + words[n] + ' ';
        let metrics = ctx.measureText(testLine);
        if (metrics.width > maxWidth && n > 0) {
            lines.push(line);
            line = words[n] + ' ';
        } else {
            line = testLine;
        }
    }
    lines.push(line);

    const lineHeight = (baseSize + 15) * scale;
    const totalHeight = lines.length * lineHeight;
    const startY = (h / 2) - (totalHeight / 2) + (lineHeight / 2);

    // Apply Styles to Canvas
    const style = customMetadata.lyricsStyle || 'minimal';
    const mainColor = customMetadata.primaryColor || '#ffffff';
    const glowAmount = customMetadata.glowIntensity || 25;

    lines.forEach((l, i) => {
        const lx = w / 2;
        const ly = startY + (i * lineHeight);
        const text = l.trim();

        if (style === 'neon') {
            ctx.shadowColor = mainColor;
            ctx.shadowBlur = glowAmount * scale;
            ctx.fillStyle = mainColor;
            ctx.fillText(text, lx, ly);
            // Second pass for depth
            ctx.shadowColor = 'rgba(255, 255, 255, 0.5)';
            ctx.shadowBlur = (glowAmount / 2) * scale;
            ctx.fillText(text, lx, ly);
        } else if (style === 'gold') {
            const grad = ctx.createLinearGradient(lx - 200 * scale, ly, lx + 200 * scale, ly);
            grad.addColorStop(0, '#b8860b');
            grad.addColorStop(0.5, mainColor === '#ffffff' ? '#ffd700' : mainColor);
            grad.addColorStop(1, '#b8860b');
            ctx.fillStyle = grad;
            ctx.shadowColor = 'rgba(0, 0, 0, 0.8)';
            ctx.shadowBlur = (glowAmount / 2) * scale;
            ctx.fillText(text, lx, ly);
        } else if (style === 'glass') {
            ctx.save();
            ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
            const tw = ctx.measureText(text).width;
            ctx.fillRect(lx - tw / 2 - 20 * scale, ly - lineHeight / 2, tw + 40 * scale, lineHeight);
            ctx.restore();
            ctx.fillStyle = mainColor;
            ctx.shadowColor = 'rgba(0, 0, 0, 0.5)';
            ctx.shadowBlur = (glowAmount / 2) * scale;
            ctx.fillText(text, lx, ly);
        } else {
            ctx.fillStyle = mainColor;
            ctx.shadowColor = 'rgba(0, 0, 0, 0.8)';
            ctx.shadowBlur = glowAmount * scale;
            ctx.fillText(text, lx, ly);
        }
    });
    ctx.restore();
}

// Function to update lyrics display based on current time
function updateLyrics() {
    if (!songLyrics.length) {
        currentLyricText = '';
        lyricsOverlay.textContent = '';
        lyricsOverlay.classList.remove('active');
        return;
    }

    // Apply offset (LRC offset is in ms, we use seconds)
    const currentTime = audioTag.currentTime - (songLyricsOffset / 1000);
    let activeLyric = '';

    // Find the current lyric (binary search or just find the last one before current time)
    // For smaller arrays, simple iteration is fine and safer
    for (let i = 0; i < songLyrics.length; i++) {
        if (currentTime >= songLyrics[i].time) {
            activeLyric = songLyrics[i].text;
        } else {
            break;
        }
    }

    if (activeLyric !== currentLyricText) {
        currentLyricText = activeLyric;
        lyricsOverlay.textContent = activeLyric;
        if (activeLyric) {
            lyricsOverlay.classList.add('active');
            editLyricsBtn.classList.add('visible');
            // Lyrics changed, mark dirty
            isLyricsDirty = true;
        } else {
            lyricsOverlay.classList.remove('active');
            editLyricsBtn.classList.remove('visible');
            // Lyrics cleared, mark dirty
            isLyricsDirty = true;
        }
    }
}

// Function to parse LRC content with multi-timestamp support
function parseLRC(lrcContent) {
    const lines = lrcContent.split('\n');
    const lyrics = [];
    songLyricsOffset = 0; // Reset offset

    // Regex optimized to catch [mm:ss.xx] or [mm:ss:xx] or [mm:ss]
    const timeRegex = /\[(\d+):(\d+)([:.]\d+)?\]/g;
    const offsetRegex = /\[offset:(-?\d+)\]/i;

    lines.forEach(line => {
        // Check for offset tag
        const offsetMatch = line.match(offsetRegex);
        if (offsetMatch) {
            songLyricsOffset = parseInt(offsetMatch[1]);
            return;
        }

        const timeTags = [];
        let match;

        // Extract all time tags from the line (LRC can have multiple like [01:02.03][02:03.04] Text)
        while ((match = timeRegex.exec(line)) !== null) {
            const minutes = parseInt(match[1]);
            const seconds = parseInt(match[2]);
            const msPart = match[3] ? parseFloat(match[3].replace(':', '.')) : 0;
            const time = minutes * 60 + seconds + msPart;
            timeTags.push(time);
        }

        // The text is whatever is left after all tags are removed
        const text = line.replace(timeRegex, '').trim();

        if (text) {
            timeTags.forEach(time => {
                lyrics.push({ time, text });
            });
        }
    });

    // Sort lyrics by time (essential for multi-tag lines)
    console.log('Parsed LRC with offset:', songLyricsOffset);
    return lyrics.sort((a, b) => a.time - b.time);
}

// Helper function to load cover image
function loadCoverImage(imageUrl) {
    if (!imageUrl) {
        coverImage = null;
        return;
    }

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
        coverImage = img;
    };
    img.onerror = () => {
        console.error('Failed to load cover image');
        coverImage = null;
    };
    img.src = imageUrl;
}

// Function to update cover image and set dirty flag
function updateCoverImage(imageUrl) {
    if (!imageUrl) {
        coverImage = null;
        isMetadataDirty = true;
        return;
    }

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
        coverImage = img;
        isMetadataDirty = true;
    };
    img.onerror = () => {
        console.error('Failed to load cover image');
        coverImage = null;
        isMetadataDirty = true;
    };
    img.src = imageUrl;
}

function loadPreset(key) {
    if (visualizer) {
        const preset = presets[key];
        visualizer.loadPreset(preset, 1.0); // 1.0 is transition time in seconds
    }
}

// Metadata Extraction
function extractMetadata(file) {
    if (window.jsmediatags) {
        window.jsmediatags.read(file, {
            onSuccess: function (tag) {
                const tags = tag.tags;
                const title = tags.title || file.name;
                const artist = tags.artist || "Artista Desconocido";

                metaTitle.textContent = title;
                metaArtist.textContent = artist;
                songNameLabel.textContent = tags.title ? `${artist} - ${title}` : file.name;

                // Pre-fill editor fields
                editTitle.value = title;
                editArtist.value = artist;

                if (tags.picture) {
                    const { data, format } = tags.picture;
                    let base64String = "";
                    for (let i = 0; i < data.length; i++) {
                        base64String += String.fromCharCode(data[i]);
                    }
                    const imageUrl = `data:${format};base64,${window.btoa(base64String)}`;

                    // Update main display
                    albumArt.src = imageUrl;
                    albumArt.style.display = 'block';
                    albumArtPlaceholder.style.display = 'none';

                    // Update editor preview
                    coverPreviewImg.src = imageUrl;
                    coverPreviewImg.style.display = 'block';
                    coverPreviewPlaceholder.style.display = 'none';
                    customMetadata.coverUrl = imageUrl;

                    // Load image for canvas drawing
                    updateCoverImage(imageUrl);
                    isMetadataDirty = true;
                } else {
                    albumArt.style.display = 'none';
                    albumArtPlaceholder.style.display = 'flex';
                    coverPreviewImg.style.display = 'none';
                    coverPreviewPlaceholder.style.display = 'flex';
                }
            },
            onError: function (error) {
                console.error('jsmediatags error:', error);
                const title = file.name;
                const artist = "Artista Desconocido";

                metaTitle.textContent = title;
                metaArtist.textContent = artist;

                // Pre-fill editor fields
                editTitle.value = title;
                editArtist.value = artist;

                albumArt.style.display = 'none';
                albumArtPlaceholder.style.display = 'flex';
                coverPreviewImg.style.display = 'none';
                coverPreviewPlaceholder.style.display = 'flex';
                coverPreviewImg.style.display = 'none';
                coverPreviewPlaceholder.style.display = 'flex';
                isMetadataDirty = true;
            }
        });
    }
}

// Playback State Synchronization
audioTag.addEventListener('play', () => {
    playPauseIcon.textContent = '⏸';
});

audioTag.addEventListener('pause', () => {
    playPauseIcon.textContent = '▶';
});

audioTag.addEventListener('ended', () => {
    playPauseIcon.textContent = '▶';
    seekBar.value = 0;
});

// Update seek bar and labels
audioTag.addEventListener('timeupdate', () => {
    const duration = audioTag.duration;
    if (!isNaN(duration)) {
        const progress = (audioTag.currentTime / duration) * 100;
        seekBar.value = progress;
        currentTimeLabel.textContent = formatTime(audioTag.currentTime);
        totalTimeLabel.textContent = formatTime(duration);
    }
});

function formatTime(seconds) {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
}

audioTag.addEventListener('loadedmetadata', () => {
    totalTimeLabel.textContent = formatTime(audioTag.duration);
});

audioFileInput.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (file) {
        currentAudioFile = file;
        initVisualizer();

        extractMetadata(file);

        const url = URL.createObjectURL(file);
        audioTag.src = url;
        playbackControls.style.display = 'flex';
        uploadBtn.style.display = 'none';

        // Don't connect audio yet - wait for user to save metadata
        audioSetupComplete = false;

        // Show metadata editor instead of auto-playing
        metadataEditor.classList.add('active');
    }
});

// Controls
uploadBtn.addEventListener('click', () => audioFileInput.click());

playPauseBtn.addEventListener('click', () => {
    if (audioTag.paused) {
        if (audioContext.state === 'suspended') {
            audioContext.resume();
        }
        audioTag.play();
    } else {
        audioTag.pause();
    }
});

nextBtn.addEventListener('click', () => {
    currentPresetIndex = (currentPresetIndex + 1) % presetKeys.length;
    presetSelect.value = currentPresetIndex;
    loadPreset(presetKeys[currentPresetIndex]);
});

prevBtn.addEventListener('click', () => {
    currentPresetIndex = (currentPresetIndex - 1 + presetKeys.length) % presetKeys.length;
    presetSelect.value = currentPresetIndex;
    loadPreset(presetKeys[currentPresetIndex]);
});

presetSelect.addEventListener('change', (e) => {
    currentPresetIndex = parseInt(e.target.value);
    loadPreset(presetKeys[currentPresetIndex]);
});

// Seek Bar Interaction
seekBar.addEventListener('input', () => {
    const duration = audioTag.duration;
    if (!isNaN(duration)) {
        const seekTime = (seekBar.value / 100) * duration;
        audioTag.currentTime = seekTime;
    }
});

// Recording Feature - Optimized for maximum quality
function startRecording() {
    recordedChunks = [];

    // Initialize recording canvas at 4K resolution
    recordingCanvas.width = RECORDING_WIDTH;
    recordingCanvas.height = RECORDING_HEIGHT;

    // Ensure compositing happens at 60fps for smooth recording
    const stream = recordingCanvas.captureStream(RECORDING_FPS);

    // Capture audio with high quality
    const audioStream = audioContext.createMediaStreamDestination();
    if (source) {
        source.connect(audioStream);
    }

    const combinedStream = new MediaStream([
        ...stream.getVideoTracks(),
        ...audioStream.stream.getAudioTracks()
    ]);

    // Use high bitrate and preferred codecs for exceptional quality
    const options = {
        videoBitsPerSecond: RECORDING_BITRATE,
        audioBitsPerSecond: RECORDING_AUDIO_BITRATE
    };

    // Try high quality codecs in order of preference (AV1 > VP9 > VP8)
    const types = [
        'video/webm;codecs=av1,opus',     // Best: AV1 codec (newest, best compression)
        'video/webm;codecs=vp9,opus',      // Great: VP9 codec (widely supported)
        'video/webm;codecs=vp9',           // VP9 without opus fallback
        'video/webm;codecs=vp8,opus',      // Good: VP8 codec
        'video/webm'                        // Fallback
    ];

    for (const type of types) {
        if (MediaRecorder.isTypeSupported(type)) {
            options.mimeType = type;
            console.log(`🎥 Recording with codec: ${type} at ${RECORDING_BITRATE / 1000000}Mbps`);
            break;
        }
    }

    mediaRecorder = new MediaRecorder(combinedStream, options);

    mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) {
            recordedChunks.push(e.data);
            console.log(`📦 Chunk ${recordedChunks.length}: ${(e.data.size / 1024 / 1024).toFixed(2)}MB`);
        }
    };

    mediaRecorder.onstop = () => {
        const blob = new Blob(recordedChunks, { type: 'video/webm' });
        const totalSize = (blob.size / 1024 / 1024).toFixed(2);
        console.log(`✅ Recording complete: ${totalSize}MB`);

        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${customMetadata.artist || 'Artist'} - ${customMetadata.title || 'Track'}.webm`;
        a.click();
        window.URL.revokeObjectURL(url);

        // Remove recording class
        document.body.classList.remove('recording');
    };

    // Start with timeslice for better encoding performance
    mediaRecorder.start(RECORDING_TIMESLICE);
    isRecording = true;
    recordBtn.classList.add('active');
    recordingStatus.style.display = 'flex';

    // Add recording class to ensure metadata draws on canvas
    document.body.classList.add('recording');
    metadataOverlay.classList.add('visible');
}

// Auto-Download: Restart song and record full track automatically
function startAutoDownloadRecording() {
    if (!audioTag.src) {
        alert('⚠️ Por favor carga una canción primero');
        return;
    }

    if (isRecording) {
        alert('⚠️ Ya hay una grabación en progreso');
        return;
    }

    // Show countdown
    let count = 3;
    countdownOverlay.classList.add('active');
    countdownNumber.textContent = count;

    const timer = setInterval(() => {
        count--;
        if (count > 0) {
            countdownNumber.textContent = count;
        } else {
            clearInterval(timer);
            countdownOverlay.classList.remove('active');

            // Reset to beginning
            audioTag.currentTime = 0;

            // Start recording
            startRecording();

            // Start playback
            if (audioContext.state === 'suspended') {
                audioContext.resume().then(() => {
                    audioTag.play();
                });
            } else {
                audioTag.play();
            }

            // Auto-stop when song ends
            const handleEnded = () => {
                stopRecording();
                audioTag.removeEventListener('ended', handleEnded);
                console.log('🎬 Auto-download recording completed!');
            };
            audioTag.addEventListener('ended', handleEnded);

            console.log('🎬 Auto-download recording started!');
        }
    }, 1000);
}

function stopRecording() {
    if (mediaRecorder && isRecording) {
        mediaRecorder.stop();
        isRecording = false;
        recordBtn.classList.remove('active');
        recordingStatus.style.display = 'none';

        // Hide metadata overlay if not in fullscreen
        if (!document.fullscreenElement) {
            metadataOverlay.classList.remove('visible');
        }
    }
}

recordBtn.addEventListener('click', () => {
    if (!isRecording) {
        startCountdown();
    } else {
        stopRecording();
    }
});

// Auto-download button - Records full song automatically
autoDownloadBtn.addEventListener('click', () => {
    startAutoDownloadRecording();
});

// Offline render button - Frame-by-frame rendering
offlineRenderBtn.addEventListener('click', () => {
    startOfflineRender();
});

// Offline Rendering - Frame by Frame with FFmpeg.wasm
async function startOfflineRender() {
    if (!audioTag.src) {
        alert('⚠️ Por favor carga una canción primero');
        return;
    }

    if (isOfflineRendering) {
        alert('⚠️ Ya hay un render en progreso');
        return;
    }

    // Show progress UI
    const renderProgress = document.getElementById('renderProgress');
    const progressFill = document.getElementById('progressFill');
    const progressText = document.getElementById('progressText');
    const progressTime = document.getElementById('progressTime');
    const cancelRender = document.getElementById('cancelRender');

    renderProgress.classList.add('active');
    isOfflineRendering = true;
    renderCancelled = false;

    // Cancel handler
    const handleCancel = () => {
        renderCancelled = true;
        isOfflineRendering = false;
        renderProgress.classList.remove('active');
        progressText.textContent = 'Cancelado';
    };
    cancelRender.addEventListener('click', handleCancel, { once: true });

    try {
        console.log('🎬 Starting offline render...');

        // Configuration
        const duration = audioTag.duration;
        const fps = 60;
        const width = 1920; // 1080p for faster processing
        const height = 1080;
        const totalFrames = Math.floor(duration * fps);

        console.log(`📊 Render config: ${width}x${height} @ ${fps}fps, duration: ${duration.toFixed(2)}s, total frames: ${totalFrames}`);

        progressText.textContent = 'Inicializando FFmpeg...';


        // Initialize FFmpeg
        if (!ffmpeg) {
            console.log('⏳ Loading FFmpeg for the first time...');
            ffmpeg = new FFmpeg();
            ffmpeg.on('log', ({ message }) => {
                console.log('[FFmpeg]', message);
            });

            ffmpeg.on('progress', ({ progress, time }) => {
                if (progress > 0 && progress < 1) {
                    const percent = Math.round(progress * 100);
                    progressFill.style.width = `${50 + percent / 2}%`; // 50-100%
                    progressText.textContent = `Procesando con FFmpeg: ${percent}%`;
                    console.log(`🔄 FFmpeg progress: ${percent}%`);
                }
            });

            // Load FFmpeg with progress feedback  
            const baseURL = 'https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.6/dist/esm';
            try {
                console.log('📥 Descargando FFmpeg core desde CDN...');
                progressText.textContent = 'Descargando FFmpeg core...';
                const coreURL = await toBlobURL(`${baseURL}/ffmpeg-core.js`, 'text/javascript');
                console.log('✅ FFmpeg core descargado');

                console.log('📥 Descargando FFmpeg WASM...');
                progressText.textContent = 'Descargando FFmpeg WASM (esto puede tomar un momento)...';
                const wasmURL = await toBlobURL(`${baseURL}/ffmpeg-core.wasm`, 'application/wasm');
                console.log('✅ FFmpeg WASM descargado');

                progressText.textContent = 'Inicializando FFmpeg...';
                await ffmpeg.load({
                    coreURL,
                    wasmURL,
                });
                console.log('✅ FFmpeg loaded successfully');
            } catch (loadError) {
                console.error('❌ Failed to load FFmpeg:', loadError);
                throw new Error(`No se pudo cargar FFmpeg: ${loadError.message}`);
            }
        } else {
            console.log('✅ FFmpeg already loaded');
        }


        if (renderCancelled) {
            console.log('🚫 Render cancelled during FFmpeg load');
            return;
        }

        progressText.textContent = `Capturando ${totalFrames} frames...`;
        progressTime.textContent = `Esto tomará aproximadamente ${Math.round(duration * 2)} segundos`;
        console.log(`📹 Starting frame capture...`);

        // Create offscreen canvas for frame capture
        const offscreenCanvas = document.createElement('canvas');
        offscreenCanvas.width = width;
        offscreenCanvas.height = height;
        const offscreenCtx = offscreenCanvas.getContext('2d', {
            alpha: false,
            desynchronized: false
        });
        console.log(`🖼️ Created offscreen canvas: ${width}x${height}`);

        // CRITICAL FIX: Keep audio playing but muted so Butterchurn gets audio data
        const wasPlaying = !audioTag.paused;
        const originalVolume = audioTag.volume;
        audioTag.volume = 0; // Mute instead of pause
        audioTag.currentTime = 0; // Start from beginning

        // Ensure audio context is running
        if (audioContext.state === 'suspended') {
            await audioContext.resume();
            console.log('🔊 Resumed audio context');
        }

        // Start playing for Butterchurn to receive audio data
        await audioTag.play();
        console.log('▶️ Audio playing (muted) for frame capture');

        const startTime = performance.now();
        const frames = [];
        let lastLoggedPercent = -1;

        // Capture frames by letting audio play in real-time
        for (let frameNum = 0; frameNum < totalFrames; frameNum++) {
            if (renderCancelled) {
                audioTag.pause();
                audioTag.volume = originalVolume;
                progressText.textContent = 'Cancelado';
                console.log('🚫 Render cancelled during frame capture');
                return;
            }

            const targetTime = frameNum / fps;

            // Sync audio to target time (allow small drift for smoother playback)
            const drift = Math.abs(audioTag.currentTime - targetTime);
            if (drift > 0.1) {
                audioTag.currentTime = targetTime;
                // Small delay for seek to complete
                await new Promise(resolve => setTimeout(resolve, 10));
            }

            // Wait for next animation frame for smooth capture
            await new Promise(resolve => requestAnimationFrame(resolve));

            // Manually trigger visualization render
            if (visualizer) {
                visualizer.render();
            }

            // Update lyrics for current time
            updateLyrics();

            // Clear offscreen canvas
            offscreenCtx.fillStyle = '#000000';
            offscreenCtx.fillRect(0, 0, width, height);

            // Draw main canvas (visualization)
            offscreenCtx.drawImage(canvas, 0, 0, width, height);

            // Draw metadata overlay
            // Update metadata cache on first frame
            if (frameNum === 0 || isMetadataDirty) {
                updateMetadataCache();
                isMetadataDirty = false;
            }

            // Draw metadata
            const scale = width / RECORDING_WIDTH;
            offscreenCtx.save();
            offscreenCtx.scale(scale, scale);
            offscreenCtx.drawImage(metadataCanvas, 0, 0);
            offscreenCtx.restore();

            // Draw lyrics if present
            if (currentLyricText) {
                updateLyricsCache();
                offscreenCtx.save();
                offscreenCtx.scale(scale, scale);
                offscreenCtx.drawImage(lyricsCanvas, 0, 0);
                offscreenCtx.restore();
            }

            // Convert to blob
            const blob = await new Promise(resolve => offscreenCanvas.toBlob(resolve, 'image/png'));
            frames.push(blob);

            // Update progress
            const percent = Math.round((frameNum / totalFrames) * 50); // 0-50%
            progressFill.style.width = `${percent}%`;
            progressText.textContent = `Frame ${frameNum + 1}/${totalFrames} (${percent * 2}%)`;

            // Log progress every 10%
            const currentPercent = Math.floor((frameNum / totalFrames) * 100);
            if (currentPercent >= lastLoggedPercent + 10) {
                console.log(`📸 Captured ${frameNum + 1}/${totalFrames} frames (${currentPercent}%)`);
                lastLoggedPercent = currentPercent;
            }

            // Update time estimate
            const elapsed = (performance.now() - startTime) / 1000;
            const remaining = (elapsed / (frameNum + 1)) * (totalFrames - frameNum - 1);
            progressTime.textContent = `Tiempo restante: ~${Math.round(remaining)}s`;
        }

        // Restore audio state
        audioTag.pause();
        audioTag.volume = originalVolume;
        console.log(`✅ Captured all ${totalFrames} frames`);

        if (renderCancelled) {
            console.log('🚫 Render cancelled after frame capture');
            return;
        }

        progressText.textContent = 'Escribiendo frames a FFmpeg...';
        progressFill.style.width = '50%';
        console.log(`💾 Writing ${frames.length} frames to FFmpeg...`);

        // Write frames to FFmpeg
        for (let i = 0; i < frames.length; i++) {
            const frameData = new Uint8Array(await frames[i].arrayBuffer());
            await ffmpeg.writeFile(`frame_${String(i).padStart(5, '0')}.png`, frameData);

            // Log every 1000 frames
            if (i > 0 && i % 1000 === 0) {
                console.log(`💾 Wrote ${i}/${frames.length} frames to FFmpeg`);
            }
        }
        console.log('✅ All frames written to FFmpeg');

        if (renderCancelled) {
            console.log('🚫 Render cancelled before video generation');
            return;
        }

        progressText.textContent = 'Generando video desde frames...';
        console.log('🎞️ Creating video from frames...');

        // Create video from frames
        await ffmpeg.exec([
            '-framerate', String(fps),
            '-i', 'frame_%05d.png',
            '-c:v', 'libx264',
            '-pix_fmt', 'yuv420p',
            '-preset', 'fast',
            '-crf', '18',
            'video.mp4'
        ]);
        console.log('✅ Video created from frames');

        if (renderCancelled) {
            console.log('🚫 Render cancelled before audio merge');
            return;
        }

        progressText.textContent = 'Añadiendo audio...';
        console.log('🔊 Fetching audio file...');

        // Write audio file
        const audioBlob = await fetch(audioTag.src).then(r => r.blob());
        const audioData = new Uint8Array(await audioBlob.arrayBuffer());
        await ffmpeg.writeFile('audio.mp3', audioData);
        console.log(`✅ Audio file written (${(audioData.length / 1024 / 1024).toFixed(2)}MB)`);

        console.log('🎵 Merging video and audio...');
        // Combine video and audio
        await ffmpeg.exec([
            '-i', 'video.mp4',
            '-i', 'audio.mp3',
            '-c:v', 'copy',
            '-c:a', 'aac',
            '-b:a', '320k',
            '-shortest',
            'output.mp4'
        ]);
        console.log('✅ Video and audio merged');

        // Read final video
        progressText.textContent = 'Descargando video...';
        console.log('📥 Reading final video file...');
        const data = await ffmpeg.readFile('output.mp4');
        const videoSize = (data.length / 1024 / 1024).toFixed(2);
        console.log(`✅ Final video ready (${videoSize}MB)`);

        // Create download
        const videoBlob = new Blob([data.buffer], { type: 'video/mp4' });
        const url = URL.createObjectURL(videoBlob);
        const a = document.createElement('a');
        const filename = `${customMetadata.artist || 'Artist'} - ${customMetadata.title || 'Track'}_OFFLINE.mp4`;
        a.href = url;
        a.download = filename;
        a.click();
        URL.revokeObjectURL(url);
        console.log(`💾 Video downloaded: ${filename}`);

        // Cleanup FFmpeg files
        console.log('🧹 Cleaning up temporary files...');
        try {
            for (let i = 0; i < frames.length; i++) {
                await ffmpeg.deleteFile(`frame_${String(i).padStart(5, '0')}.png`);
            }
            await ffmpeg.deleteFile('video.mp4');
            await ffmpeg.deleteFile('audio.mp3');
            await ffmpeg.deleteFile('output.mp4');
            console.log('✅ Cleanup complete');
        } catch (e) {
            console.log('⚠️ Cleanup error (non-critical):', e);
        }

        progressText.textContent = '✅ ¡Render completo!';
        progressFill.style.width = '100%';
        progressTime.textContent = `Video sin lag descargado exitosamente`;

        setTimeout(() => {
            renderProgress.classList.remove('active');
            isOfflineRendering = false;

            // Resume playback if it was playing
            if (wasPlaying) {
                audioTag.currentTime = 0;
                audioTag.play();
            }
        }, 3000);

    } catch (error) {
        console.error('❌ Offline render error:', error);
        console.error('Stack trace:', error.stack);

        // Show user-friendly error message
        let errorMsg = error.message;
        if (error.message.includes('FFmpeg')) {
            errorMsg = 'Error cargando FFmpeg. Verifica tu conexión a internet.';
        } else if (error.message.includes('Audio')) {
            errorMsg = 'Error con el archivo de audio. Intenta con otro archivo.';
        }

        progressText.textContent = `❌ Error: ${errorMsg}`;
        progressTime.textContent = 'Revisa la consola para más detalles';
        progressFill.style.width = '0%';
        progressFill.style.backgroundColor = '#ff4444';

        setTimeout(() => {
            renderProgress.classList.remove('active');
            isOfflineRendering = false;
            progressFill.style.backgroundColor = ''; // Reset color
        }, 5000);
    }
}


function startCountdown() {
    let count = 3;
    countdownOverlay.classList.add('active');
    countdownNumber.textContent = count;

    // Play a short tick sound if desired, or just visual
    const timer = setInterval(() => {
        count--;
        if (count > 0) {
            countdownNumber.textContent = count;
        } else {
            clearInterval(timer);
            countdownOverlay.classList.remove('active');

            // Start recording flow
            audioTag.currentTime = 0;
            if (audioContext.state === 'suspended') {
                audioContext.resume().then(() => {
                    audioTag.play();
                    startRecording();
                });
            } else {
                audioTag.play();
                startRecording();
            }
        }
    }, 1000);
}

// Metadata Editor Handlers
editCover.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (file) {
        const reader = new FileReader();
        reader.onload = (event) => {
            const imageUrl = event.target.result;
            customMetadata.coverUrl = imageUrl;
            coverPreviewImg.src = imageUrl;
            coverPreviewImg.style.display = 'block';
            coverPreviewPlaceholder.style.display = 'none';

            // Load image for canvas drawing
            updateCoverImage(imageUrl);
            isMetadataDirty = true;
        };
        reader.readAsDataURL(file);
    }
});
saveMetadataBtn.addEventListener('click', () => {
    // Save custom metadata
    customMetadata.title = editTitle.value || metaTitle.textContent;
    customMetadata.artist = editArtist.value || metaArtist.textContent;
    customMetadata.lyricsStyle = lyricsStyleSelect.value;
    customMetadata.lyricsFont = lyricsFontSelect.value;
    customMetadata.fontSize = parseInt(lyricsSizeSlider.value);
    customMetadata.glowIntensity = parseInt(glowSlider.value);

    // Apply aesthetics to overlay instantly
    lyricsOverlay.className = 'lyrics-overlay ' + customMetadata.lyricsStyle;
    if (currentLyricText) {
        lyricsOverlay.classList.add('active');
        editLyricsBtn.classList.add('visible');
    }

    // Set CSS variables for dynamic styles
    lyricsOverlay.style.fontFamily = customMetadata.lyricsFont;
    lyricsOverlay.style.setProperty('--lyrics-size', `${customMetadata.fontSize}px`);
    lyricsOverlay.style.setProperty('--lyrics-color', customMetadata.primaryColor);

    if (customMetadata.lyricsStyle === 'neon') {
        lyricsOverlay.style.textShadow = `0 0 ${customMetadata.glowIntensity}px ${customMetadata.primaryColor}`;
    }

    // Load lyrics from LRC file if selected
    const lrcFile = lrcFileInput.files[0];
    if (lrcFile) {
        const reader = new FileReader();
        reader.onload = (e) => {
            const content = e.target.result;
            songLyrics = parseLRC(content);
            console.log('Lyrics loaded:', songLyrics.length);
        };
        reader.readAsText(lrcFile);
    } else if (!lrcFile && !audioTag.src.startsWith('blob:')) {
        // Reset lyrics if no file is selected and we're starting a new song
        songLyrics = [];
    }

    // Update displays
    metaTitle.textContent = customMetadata.title;
    metaArtist.textContent = customMetadata.artist;
    songNameLabel.textContent = `${customMetadata.artist} - ${customMetadata.title}`;

    // Update cover if custom one was uploaded
    if (customMetadata.coverUrl) {
        albumArt.src = customMetadata.coverUrl;
        albumArt.style.display = 'block';
        albumArtPlaceholder.style.display = 'none';
    }

    // Update displays
    metaTitle.textContent = customMetadata.title;
    metaArtist.textContent = customMetadata.artist;
    songNameLabel.textContent = `${customMetadata.artist} - ${customMetadata.title}`;

    // Mark as dirty since we updated metadata/styles
    isMetadataDirty = true;
    isLyricsDirty = true;

    // Update cover if custom one was uploaded
    if (customMetadata.coverUrl) {
        albumArt.src = customMetadata.coverUrl;
        albumArt.style.display = 'block';
        albumArtPlaceholder.style.display = 'none';
    }

    // NOW connect the audio to visualizer (only once)
    if (!audioSetupComplete) {
        if (source) source.disconnect();

        source = audioContext.createMediaElementSource(audioTag);
        visualizer.connectAudio(source);
        source.connect(audioContext.destination);
        audioSetupComplete = true;
    }

    // Hide editor and start playback
    metadataEditor.classList.remove('active');

    if (audioContext.state === 'suspended') {
        audioContext.resume();
    }
    audioTag.play();
});

// UI Interactions
window.addEventListener('resize', resizeCanvas);
resizeCanvas(); // Target High-DPI immediately

function showUI() {
    uiOverlay.classList.remove('hidden');
    document.body.style.cursor = 'default';

    if (uiTimeout) clearTimeout(uiTimeout);

    // Auto-hide UI in fullscreen after 3 seconds of inactivity
    if (document.fullscreenElement) {
        uiTimeout = setTimeout(() => {
            uiOverlay.classList.add('hidden');
            document.body.style.cursor = 'none';
        }, 3000);
    }
}

document.addEventListener('mousemove', showUI);
document.addEventListener('click', (e) => {
    // If clicking on the canvas (background), toggle UI manually if not in auto-hide mode
    if (e.target === canvas || e.target === document.body) {
        if (uiOverlay.classList.contains('hidden')) {
            showUI();
        } else {
            uiOverlay.classList.add('hidden');
            if (uiTimeout) clearTimeout(uiTimeout);
        }
    }
});

// Fullscreen
fullscreenBtn.addEventListener('click', () => {
    if (!document.fullscreenElement) {
        // Put #app in fullscreen, not document.documentElement
        const app = document.getElementById('app');
        app.requestFullscreen().then(() => {
            uiOverlay.classList.add('hidden');
            metadataOverlay.classList.add('visible');
            // Hide the main header in fullscreen
            const mainHeader = document.querySelector('header.main-header');
            if (mainHeader) mainHeader.style.display = 'none';
        });
    } else {
        if (document.exitFullscreen) {
            document.exitFullscreen();
        }
    }
});

document.addEventListener('fullscreenchange', () => {
    // Force canvas resize multiple times to overcome browser notification bar
    resizeCanvas();
    setTimeout(() => resizeCanvas(), 50);
    setTimeout(() => resizeCanvas(), 100);
    setTimeout(() => resizeCanvas(), 200);

    const mainHeader = document.querySelector('header.main-header');
    if (!document.fullscreenElement) {
        uiOverlay.classList.remove('hidden');
        metadataOverlay.classList.remove('visible');
        document.body.style.cursor = 'default';
        if (uiTimeout) clearTimeout(uiTimeout);
        // Restore header when exiting fullscreen
        if (mainHeader) mainHeader.style.display = '';
        resizeCanvas();
    }
});

document.addEventListener('keydown', (e) => {
    // Prevent shortcuts if typing in any input or select
    const activeEl = document.activeElement;
    if (activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'SELECT' || activeEl.isContentEditable)) {
        return;
    }

    if (e.key.toLowerCase() === 'f') {
        fullscreenBtn.click();
    }
    if (e.key === ' ') {
        playPauseBtn.click();
    }
    if (e.key === 'ArrowRight') {
        nextBtn.click();
    }
    if (e.key === 'ArrowLeft') {
        prevBtn.click();
    }
    if (e.key.toLowerCase() === 'r') {
        recordBtn.click();
    }
});
// Floating Edit Button Handler
if (editLyricsBtn) {
    editLyricsBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        metadataEditor.classList.add('active');
    });
}

// Real-time Sliders
if (lyricsSizeSlider) {
    lyricsSizeSlider.addEventListener('input', () => {
        sizeValLabel.textContent = lyricsSizeSlider.value;
        lyricsOverlay.style.setProperty('--lyrics-size', `${lyricsSizeSlider.value}px`);
    });
}

if (glowSlider) {
    glowSlider.addEventListener('input', () => {
        glowValLabel.textContent = glowSlider.value;
        if (lyricsStyleSelect.value === 'neon' || lyricsStyleSelect.value === 'minimal') {
            lyricsOverlay.style.textShadow = `0 0 ${glowSlider.value}px ${customMetadata.primaryColor}`;
        }
    });
}

// Color Preset Selector
colorDots.forEach(dot => {
    dot.addEventListener('click', () => {
        colorDots.forEach(d => d.classList.remove('active'));
        dot.classList.add('active');
        customMetadata.primaryColor = dot.dataset.color;
        lyricsOverlay.style.setProperty('--lyrics-color', customMetadata.primaryColor);

        // Update glow color if neon
        if (lyricsStyleSelect.value === 'neon') {
            lyricsOverlay.style.textShadow = `0 0 ${glowSlider.value}px ${customMetadata.primaryColor}`;
        }
    });
});
// LRC Sync Editor Logic
function updateSyncTime() {
    if (syncEditorModal.classList.contains('active')) {
        syncCurrentTimeLabel.textContent = formatTime(audioTag.currentTime);
        requestAnimationFrame(updateSyncTime);
    }
}

function renderSyncLines() {
    lrcLinesList.innerHTML = '';
    if (!songLyrics.length) {
        lrcLinesList.innerHTML = '<div class="empty-lyrics-hint">No hay letras cargadas. Sube un archivo .lrc primero.</div>';
        return;
    }

    songLyrics.forEach((line, index) => {
        const div = document.createElement('div');
        div.className = 'lrc-line-item';
        div.dataset.index = index;

        div.innerHTML = `
            <input type="number" step="0.01" class="line-time-input" value="${line.time.toFixed(2)}">
            <input type="text" class="line-text-input" value="${line.text}">
            <button class="btn btn-secondary btn-small sync-line-now" title="Sincronizar con el tiempo actual">⏱️</button>
            <button class="btn btn-secondary btn-small play-line" title="Reproducir desde aquí">▶</button>
        `;

        // Event Listeners for each line
        const timeInput = div.querySelector('.line-time-input');
        const textInput = div.querySelector('.line-text-input');
        const syncNow = div.querySelector('.sync-line-now');
        const playLine = div.querySelector('.play-line');

        timeInput.addEventListener('change', () => {
            songLyrics[index].time = parseFloat(timeInput.value);
        });
        textInput.addEventListener('change', () => {
            songLyrics[index].text = textInput.value;
        });
        syncNow.addEventListener('click', () => {
            songLyrics[index].time = audioTag.currentTime;
            timeInput.value = audioTag.currentTime.toFixed(2);
            div.classList.add('active');
            setTimeout(() => div.classList.remove('active'), 500);
        });
        playLine.addEventListener('click', () => {
            audioTag.currentTime = songLyrics[index].time;
            if (audioTag.paused) audioTag.play();
        });

        lrcLinesList.appendChild(div);
    });
}

if (openSyncEditorBtn) {
    openSyncEditorBtn.addEventListener('click', (e) => {
        e.preventDefault();
        syncEditorModal.classList.add('active');
        renderSyncLines();
        updateSyncTime();
    });
}

if (closeSyncEditorBtn) {
    closeSyncEditorBtn.addEventListener('click', () => {
        syncEditorModal.classList.remove('active');
    });
}

if (saveSyncChangesBtn) {
    saveSyncChangesBtn.addEventListener('click', () => {
        // Sort lyrics by time just in case some were manually swapped
        songLyrics.sort((a, b) => a.time - b.time);
        syncEditorModal.classList.remove('active');
        console.log('LRC Sync changes saved');
    });
}

if (applyGlobalOffsetBtn) {
    applyGlobalOffsetBtn.addEventListener('click', () => {
        const offsetSec = parseFloat(globalOffsetInput.value) / 1000;
        songLyrics.forEach(line => {
            line.time += offsetSec;
            if (line.time < 0) line.time = 0;
        });
        renderSyncLines();
        globalOffsetInput.value = 0; // Reset after apply
    });
}

if (autoSyncNextBtn) {
    autoSyncNextBtn.addEventListener('click', () => {
        // Find the first line that is ahead of current time and sync it
        const currTime = audioTag.currentTime;
        const nextLine = songLyrics.find(line => line.time > currTime);
        if (nextLine) {
            nextLine.time = currTime;
            renderSyncLines();

            // Scroll to the updated line
            const index = songLyrics.indexOf(nextLine);
            const lineEl = lrcLinesList.children[index];
            if (lineEl) {
                lineEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
                lineEl.classList.add('active');
                setTimeout(() => lineEl.classList.remove('active'), 1000);
            }
        }
    });
}

// --- Project Export for Python ---
if (typeof exportProjectBtn !== 'undefined' && exportProjectBtn) {
    exportProjectBtn.addEventListener('click', exportProject);
}

function exportProject() {
    if (!audioFileInput) {
        alert("Primero carga una canción.");
        return;
    }

    const projectData = {
        version: "1.0",
        songName: audioFileInput.files[0] ? audioFileInput.files[0].name : "unknown.mp3",
        metadata: {
            title: metaTitle.textContent,
            artist: metaArtist.textContent,
            hasAlbumArt: !!albumArt.src && !albumArt.src.includes('placeholder'),
        },
        lyrics: typeof lyrics !== 'undefined' ? lyrics : []
    };

    const dataStr = JSON.stringify(projectData, null, 2);
    const blob = new Blob([dataStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);

    const a = document.createElement('a');
    a.href = url;
    a.download = `${projectData.songName.split('.')[0]}_project.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    alert("Proyecto exportado exitosamente. Ahora puedes abrirlo en la aplicación de Python para renderizar en alta calidad.");
}

// --- Python Render Integration ---
if (pythonRenderBtn) {
    pythonRenderBtn.addEventListener('click', startPythonRender);
}

async function startPythonRender() {
    if (!audioTag.src || audioTag.src === '') {
        alert("Primero carga una canción.");
        return;
    }

    if (!confirm("Esto iniciará el renderizado en alta calidad (4K) usando Python. ¿Deseas continuar?")) {
        return;
    }

    pythonRenderBtn.classList.add('loading');

    try {
        // 1. Prepare data
        const songFile = audioFileInput.files[0];
        let audioBase64 = null;

        // We need the audio as base64 to send it to the bridge
        if (songFile) {
            audioBase64 = await fileToBase64(songFile);
        }

        let coverBase64 = customMetadata.coverUrl;

        const projectData = {
            songName: songFile ? songFile.name : "unknown.mp3",
            audioBase64: audioBase64,
            coverBase64: coverBase64,
            metadata: {
                title: metaTitle.textContent,
                artist: metaArtist.textContent,
                hasAlbumArt: !!coverBase64
            },
            lyrics: songLyrics
        };

        // 2. Send to Bridge
        const response = await fetch('http://localhost:5000/render', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(projectData)
        });

        const result = await response.json();

        if (result.status === 'started') {
            alert("¡Renderizado iniciado! El video se guardará en la carpeta 'python_visualizer/render_queue'.\nPuedes ver el progreso en la terminal de Python.");
        } else {
            throw new Error(result.message);
        }

    } catch (err) {
        console.error("Python Render Error:", err);
        alert("Error al iniciar el renderizado: " + err.message + "\n¿Está ejecutándose el servidor Bridge (puerto 5000)?");
    } finally {
        pythonRenderBtn.classList.remove('loading');
    }
}

function fileToBase64(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.readAsDataURL(file);
        reader.onload = () => resolve(reader.result);
        reader.onerror = error => reject(error);
    });
}

// Supabase Cloud Rendering Flow
async function startCloudRender() {
    if (!currentAudioFile || !audioTag.src) {
        alert('⚠️ Por favor carga una canción primero');
        return;
    }

    if (supabaseAnonKey === 'TU_API_KEY_ANON_AQUI') {
        alert('⚠️ Error de configuración: Falta la API Key de Supabase en el archivo .env');
        return;
    }

    const renderProgress = document.getElementById('renderProgress');
    const progressFill = document.getElementById('progressFill');
    const progressText = document.getElementById('progressText');
    const progressTime = document.getElementById('progressTime');

    renderProgress.classList.add('active');
    progressText.textContent = 'Subiendo audio a la nube...';
    progressFill.style.width = '10%';

    try {
        // 1. Upload audio to Supabase Storage
        const fileExt = currentAudioFile.name.split('.').pop();
        const fileName = `${Date.now()}.${fileExt}`;
        const filePath = `${fileName}`;

        const { data: uploadData, error: uploadError } = await supabase.storage
            .from('audio-uploads')
            .upload(filePath, currentAudioFile);

        if (uploadError) throw uploadError;

        progressText.textContent = 'Registrando trabajo de renderizado...';
        progressFill.style.width = '30%';

        // 2. Insert job into database
        const { data: jobData, error: jobError } = await supabase
            .from('render_jobs')
            .insert([{
                song_name: currentAudioFile.name,
                status: 'pending',
                metadata: {
                    title: customMetadata.title,
                    artist: customMetadata.artist,
                    preset: presetKeys[currentPresetIndex],
                    lyrics: songLyrics,
                    lyricsOffset: songLyricsOffset,
                    audioUrl: filePath
                }
            }])
            .select()
            .single();

        if (jobError) throw jobError;

        const jobId = jobData.id;
        progressText.textContent = 'Esperando al servidor de renderizado...';
        progressFill.style.width = '50%';

        // 3. Subscribe to real-time updates for this job
        const subscription = supabase
            .channel('render_updates')
            .on('postgres_changes', {
                event: 'UPDATE',
                schema: 'public',
                table: 'render_jobs',
                filter: `id=eq.${jobId}`
            }, (payload) => {
                const updatedJob = payload.new;

                if (updatedJob.status === 'rendering') {
                    progressText.textContent = 'Renderizando video (esto puede tardar unos minutos)...';
                    progressFill.style.width = '70%';
                } else if (updatedJob.status === 'completed') {
                    progressText.textContent = '¡Renderizado completo!';
                    progressFill.style.width = '100%';
                    subscription.unsubscribe();

                    // Show download link
                    setTimeout(() => {
                        const a = document.createElement('a');
                        a.href = updatedJob.render_url;
                        a.download = `${updatedJob.song_name}_render.mp4`;
                        a.className = 'btn btn-primary';
                        a.textContent = 'Descargar Video Final';
                        a.style.marginTop = '10px';

                        // Replace content in progress UI
                        const content = document.querySelector('.progress-content');
                        content.innerHTML = `<h3>✅ Video Listo</h3>`;
                        content.appendChild(a);

                        const closeBtn = document.createElement('button');
                        closeBtn.textContent = 'Cerrar';
                        closeBtn.className = 'btn btn-secondary';
                        closeBtn.style.marginLeft = '10px';
                        closeBtn.onclick = () => renderProgress.classList.remove('active');
                        content.appendChild(closeBtn);
                    }, 1000);
                } else if (updatedJob.status === 'error') {
                    progressText.textContent = `Error: ${updatedJob.error_message}`;
                    progressFill.style.backgroundColor = '#ff4d4d';
                    subscription.unsubscribe();
                }
            })
            .subscribe();

    } catch (error) {
        console.error('Cloud render error:', error);
        alert(`❌ Error al iniciar render: ${error.message}`);
        renderProgress.classList.remove('active');
    }
}

if (supabaseRenderBtn) {
    supabaseRenderBtn.addEventListener('click', startCloudRender);
}
