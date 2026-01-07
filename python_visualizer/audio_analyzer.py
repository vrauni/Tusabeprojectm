import librosa
import numpy as np

class AudioAnalyzer:
    def __init__(self):
        self.y = None
        self.sr = None
        self.audio_path = None
        self.onset_env = None
        self.beats = None
        self.hop_length = 512
        self.n_fft = 2048

    def load_track(self, path):
        print(f"Loading track: {path}")
        self.audio_path = path
        self.y, self.sr = librosa.load(path, sr=None)
        
        # Pre-compute onset strength for beat detection
        self.onset_env = librosa.onset.onset_strength(y=self.y, sr=self.sr)
        self.duration = librosa.get_duration(y=self.y, sr=self.sr)
        
        # Pre-compute STFT for faster rendering/playback
        self.s_magnitude = None
        print(f"Track loaded. Duration: {self.duration:.2f}s")

    def pre_compute_stft(self):
        print("Pre-computing spectrum (this will make rendering MUCH faster)...")
        # Compute STFT
        stft = librosa.stft(self.y, n_fft=self.n_fft, hop_length=self.hop_length)
        # Convert to magnitude and logarithmic scale
        self.s_magnitude = np.log1p(np.abs(stft))
        # Normalize
        self.s_magnitude = self.s_magnitude / 10.0 # Adjusted for STFT magnitude
        print("Spectrum pre-computed.")

    def get_spectrum(self, current_time):
        if self.y is None:
            return np.zeros(100)
            
        # If we have pre-computed data, use it (extremely fast)
        if self.s_magnitude is not None:
            frame_index = librosa.time_to_frames(current_time, sr=self.sr, hop_length=self.hop_length)
            if frame_index < self.s_magnitude.shape[1]:
                return self.s_magnitude[:100, frame_index]
            return np.zeros(100)

        # Fallback to real-time calculation (slow)
        sample_index = int(current_time * self.sr)
        start = max(0, sample_index - self.n_fft // 2)
        end = min(len(self.y), sample_index + self.n_fft // 2)
        
        segment = self.y[start:end]
        if len(segment) < self.n_fft:
            segment = np.pad(segment, (0, self.n_fft - len(segment)))
            
        fft = np.fft.rfft(segment * np.hanning(len(segment)))
        magnitude = np.abs(fft)
        magnitude = np.log1p(magnitude) / 50.0 
        
        return magnitude[:100]

    def get_audio_data(self):
        return self.y, self.sr
