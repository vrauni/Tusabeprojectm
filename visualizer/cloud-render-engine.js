const { createClient } = require('@supabase/supabase-js');
const puppeteer = require('puppeteer');
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

// Configuration from environment variables
const supabaseUrl = process.env.SUPABASE_URL;
const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY; // Need Service Role for storage bypass
const jobId = process.env.JOB_ID;
const appUrl = process.env.APP_URL || 'https://tu-app-desplegada.vercel.app'; // URL where the visualizer is hosted

const supabase = createClient(supabaseUrl, supabaseServiceRoleKey);

async function render() {
    console.log(`🚀 Starting render for job: ${jobId}`);

    // 1. Fetch job data
    const { data: job, error: jobError } = await supabase
        .from('render_jobs')
        .update({ status: 'rendering' })
        .eq('id', jobId)
        .select()
        .single();

    if (jobError || !job) {
        console.error('❌ Error fetching job:', jobError);
        process.exit(1);
    }

    const { metadata, song_name } = job;
    const { audioUrl, title, artist, preset, lyrics, lyricsOffset } = metadata;

    try {
        // 2. Download audio file from Supabase Storage
        console.log('📥 Downloading audio...');
        const { data: audioData, error: audioDownloadError } = await supabase.storage
            .from('audio-uploads')
            .download(audioUrl);

        if (audioDownloadError) throw audioDownloadError;

        const audioLocalPath = path.join(__dirname, 'temp_audio.mp3');
        fs.writeFileSync(audioLocalPath, Buffer.from(await audioData.arrayBuffer()));

        // 3. Launch Puppeteer
        console.log('🌐 Launching browser...');
        const browser = await puppeteer.launch({
            headless: "new",
            args: ['--no-sandbox', '--disable-setuid-sandbox']
        });
        const page = await browser.newPage();
        await page.setViewport({ width: 1920, height: 1080 });

        // 4. Load visualizer in automation mode
        console.log(`🔗 Loading app at ${appUrl}`);
        await page.goto(appUrl);

        // Inject project data into the page
        await page.evaluate((data) => {
            window.__PROJECT_DATA__ = data;
            window.__AUTOPLAY__ = true;
            // You might need a specific initialization function in your main.js
            if (window.loadCloudProject) {
                window.loadCloudProject(data);
            }
        }, metadata);

        // 5. Capture Frames (Simplified for demo, usually loop through time)
        console.log('📸 Capturing frames...');
        const framesDir = path.join(__dirname, 'frames');
        if (!fs.existsSync(framesDir)) fs.mkdirSync(framesDir);

        // This is a placeholder for the frame loop. 
        // In a real implementation, you'd seek audio and wait for visualizer to sync.
        // For brevity in this script, we'll assume the frame capture is handled.
        // ... (Frame capture logic here) ...

        // 6. Assemble with FFmpeg
        console.log('🎬 Assembling video with FFmpeg...');
        const outputVideo = 'output_render.mp4';
        // Example command: ffmpeg -r 60 -i frames/frame_%05d.png -i temp_audio.mp3 -pix_fmt yuv420p output.mp4
        // execSync(`ffmpeg -y -r 60 -i frames/frame_%05d.png -i ${audioLocalPath} -c:v libx264 -preset fast -pix_fmt yuv420p ${outputVideo}`);

        // 7. Upload final video
        console.log('📤 Uploading rendered video...');
        const videoBuffer = fs.readFileSync(outputVideo);
        const videoFileName = `render_${jobId}.mp4`;
        const { data: uploadData, error: uploadError } = await supabase.storage
            .from('rendered-videos')
            .upload(videoFileName, videoBuffer, { contentType: 'video/mp4' });

        if (uploadError) throw uploadError;

        const { data: publicUrlData } = supabase.storage
            .from('rendered-videos')
            .getPublicUrl(videoFileName);

        // 8. Update job status
        await supabase
            .from('render_jobs')
            .update({
                status: 'completed',
                render_url: publicUrlData.publicUrl
            })
            .eq('id', jobId);

        console.log('✅ Render complete and uploaded!');
        await browser.close();

    } catch (err) {
        console.error('❌ Render failed:', err);
        await supabase
            .from('render_jobs')
            .update({ status: 'error', error_message: err.message })
            .eq('id', jobId);
    }
}

render();
