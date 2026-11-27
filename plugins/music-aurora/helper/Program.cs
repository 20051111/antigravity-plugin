using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using Windows.Foundation;
using Windows.Media.Control;
using Windows.Storage.Streams;

class MusicAuroraHelper
{
    // ── WASAPI Process Loopback Interop ──────────────────────────────────
    const string VIRTUAL_AUDIO_DEVICE_PROCESS_LOOPBACK = "VAD\\Process_Loopback";
    const int AUDIOCLIENT_ACTIVATION_TYPE_PROCESS_LOOPBACK = 1;
    const int PROCESS_LOOPBACK_MODE_INCLUDE_TARGET_PROCESS_TREE = 0;
    const uint AUDCLNT_STREAMFLAGS_LOOPBACK = 0x00020000;
    const int AUDCLNT_SHAREMODE_SHARED = 0;
    const int VT_BLOB = 65;

    [StructLayout(LayoutKind.Sequential)]
    struct AUDIOCLIENT_PROCESS_LOOPBACK_PARAMS
    {
        public uint TargetProcessId;
        public int ProcessLoopbackMode;
    }

    [StructLayout(LayoutKind.Sequential)]
    struct AUDIOCLIENT_ACTIVATION_PARAMS
    {
        public int ActivationType;
        public AUDIOCLIENT_PROCESS_LOOPBACK_PARAMS ProcessLoopbackParams;
    }

    [StructLayout(LayoutKind.Sequential)]
    struct PROPVARIANT_BLOB
    {
        public ushort vt;
        public ushort wReserved1;
        public ushort wReserved2;
        public ushort wReserved3;
        public uint cbSize;
        public IntPtr pBlobData;
    }

    [StructLayout(LayoutKind.Sequential)]
    struct WAVEFORMATEX
    {
        public ushort wFormatTag;
        public ushort nChannels;
        public uint nSamplesPerSec;
        public uint nAvgBytesPerSec;
        public ushort nBlockAlign;
        public ushort wBitsPerSample;
        public ushort cbSize;
    }

    [ComImport, Guid("41D949AB-9862-444A-80F6-C261334DA5EB"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IActivateAudioInterfaceCompletionHandler
    {
        void ActivateCompleted([MarshalAs(UnmanagedType.Interface)] IActivateAudioInterfaceAsyncOperation activateOperation);
    }

    [ComImport, Guid("72A22D78-CDE4-431D-B8CC-843A71199B6D"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IActivateAudioInterfaceAsyncOperation
    {
        void GetActivateResult(out int activateResult, [MarshalAs(UnmanagedType.IUnknown)] out object activatedInterface);
    }

    [ComImport, Guid("1CB9AD4C-DBFA-4c32-B178-C2F568A703B2"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAudioClient
    {
        int Initialize(int shareMode, uint streamFlags, long hnsBufferDuration, long hnsPeriodicity, IntPtr pFormat, IntPtr audioSessionGuid);
        int GetBufferSize(out uint numBufferFrames);
        int GetStreamLatency(out long hnsLatency);
        int GetCurrentPadding(out uint numPaddingFrames);
        int IsFormatSupported(int shareMode, IntPtr pFormat, out IntPtr closestMatch);
        int GetMixFormat(out IntPtr ppDeviceFormat);
        int GetDevicePeriod(out long defaultPeriod, out long minPeriod);
        int Start();
        int Stop();
        int Reset();
        int SetEventHandle(IntPtr eventHandle);
        int GetService(ref Guid riid, [MarshalAs(UnmanagedType.IUnknown)] out object ppv);
    }

    [ComImport, Guid("C8ADBD64-E71E-48a0-A4DE-185C395CD317"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAudioCaptureClient
    {
        int GetBuffer(out IntPtr ppData, out uint numFramesToRead, out uint dwFlags, out ulong devicePosition, out ulong qpcPosition);
        int ReleaseBuffer(uint numFramesRead);
        int GetNextPacketSize(out uint numFramesInNextPacket);
    }

    [ComImport, Guid("94ea2b94-e9cc-49e0-c0ff-ee64ca8f5b90"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAgileObject { }

    [DllImport("Mmdevapi.dll", ExactSpelling = true, PreserveSig = false)]
    static extern void ActivateAudioInterfaceAsync(
        [MarshalAs(UnmanagedType.LPWStr)] string deviceInterfacePath,
        [MarshalAs(UnmanagedType.LPStruct)] Guid riid,
        ref PROPVARIANT_BLOB activationParams,
        IActivateAudioInterfaceCompletionHandler completionHandler,
        out IActivateAudioInterfaceAsyncOperation activationOperation);

    class CompletionHandler : IActivateAudioInterfaceCompletionHandler, IAgileObject
    {
        public ManualResetEventSlim Done = new ManualResetEventSlim(false);
        public int ResultHr;
        public object InterfaceObj;

        public void ActivateCompleted(IActivateAudioInterfaceAsyncOperation op)
        {
            op.GetActivateResult(out ResultHr, out InterfaceObj);
            Done.Set();
        }
    }

    // ── Shared State ─────────────────────────────────────────────────────
    static readonly object OutLock = new object();
    static volatile bool _running = true;
    static volatile bool _isPlaying = false;
    static volatile uint _targetPid = 0;

    static string _lastTrackKey = "";
    static string _lastThumbSig = "";
    static bool _lastPlaying = false;
    static string[] _lastColors = new[] { "#4F8BFF", "#8B5CF6", "#38BDF8" };
    static GlobalSystemMediaTransportControlsSessionManager _smtcMgr;
    static GlobalSystemMediaTransportControlsSession _qqSession;
    static readonly AutoResetEvent _smtcRefreshEvent = new AutoResetEvent(true);

    static string ComputeThumbSig(byte[] bytes)
    {
        if (bytes == null || bytes.Length == 0) return "";
        ulong h = 14695981039346656037UL;
        for (int i = 0; i < bytes.Length; i++)
        {
            h ^= bytes[i];
            h *= 1099511628211UL;
        }
        return bytes.Length.ToString(CultureInfo.InvariantCulture) + ":" + h.ToString("X16", CultureInfo.InvariantCulture);
    }

    static void ScheduleDelayedRefresh(int delayMs)
    {
        ThreadPool.QueueUserWorkItem(_ =>
        {
            Thread.Sleep(delayMs);
            if (_running) _smtcRefreshEvent.Set();
        });
    }

    static void EmitLine(string json)
    {
        lock (OutLock)
        {
            try
            {
                Console.Out.WriteLine(json);
                Console.Out.Flush();
            }
            catch
            {
                _running = false;
            }
        }
    }

    static string JsonEsc(string s)
    {
        if (string.IsNullOrEmpty(s)) return "";
        var sb = new StringBuilder(s.Length + 8);
        foreach (char c in s)
        {
            switch (c)
            {
                case '\\': sb.Append("\\\\"); break;
                case '"': sb.Append("\\\""); break;
                case '\r': sb.Append("\\r"); break;
                case '\n': sb.Append("\\n"); break;
                case '\t': sb.Append("\\t"); break;
                default:
                    if (c < 0x20) sb.AppendFormat("\\u{0:x4}", (int)c);
                    else sb.Append(c);
                    break;
            }
        }
        return sb.ToString();
    }

    static T WaitOp<T>(IAsyncOperation<T> op, int timeoutMs = 4000)
    {
        var ev = new ManualResetEventSlim(false);
        op.Completed = (info, status) => ev.Set();
        if (!ev.Wait(timeoutMs)) throw new TimeoutException("WinRT async op timeout");
        return op.GetResults();
    }

    // ── Color Extraction (Soft Aurora Friendly Palette) ──────────────────
    static void RgbToHsl(double r, double g, double b, out double h, out double s, out double l)
    {
        r /= 255.0; g /= 255.0; b /= 255.0;
        double max = Math.Max(r, Math.Max(g, b));
        double min = Math.Min(r, Math.Min(g, b));
        l = (max + min) * 0.5;
        if (max - min < 1e-6)
        {
            h = 0; s = 0; return;
        }
        double d = max - min;
        s = l > 0.5 ? d / (2.0 - max - min) : d / (max + min);
        if (max == r) h = ((g - b) / d + (g < b ? 6.0 : 0.0)) / 6.0;
        else if (max == g) h = ((b - r) / d + 2.0) / 6.0;
        else h = ((r - g) / d + 4.0) / 6.0;
    }

    static double Hue2Rgb(double p, double q, double t)
    {
        if (t < 0) t += 1;
        if (t > 1) t -= 1;
        if (t < 1.0 / 6.0) return p + (q - p) * 6.0 * t;
        if (t < 0.5) return q;
        if (t < 2.0 / 3.0) return p + (q - p) * (2.0 / 3.0 - t) * 6.0;
        return p;
    }

    static string HslToHex(double h, double s, double l)
    {
        h = ((h % 1.0) + 1.0) % 1.0;
        s = Math.Max(0.0, Math.Min(1.0, s));
        l = Math.Max(0.0, Math.Min(1.0, l));
        double r, g, b;
        if (s < 1e-6)
        {
            r = g = b = l;
        }
        else
        {
            double q = l < 0.5 ? l * (1.0 + s) : l + s - l * s;
            double p = 2.0 * l - q;
            r = Hue2Rgb(p, q, h + 1.0 / 3.0);
            g = Hue2Rgb(p, q, h);
            b = Hue2Rgb(p, q, h - 1.0 / 3.0);
        }
        int ri = Math.Max(0, Math.Min(255, (int)Math.Round(r * 255.0)));
        int gi = Math.Max(0, Math.Min(255, (int)Math.Round(g * 255.0)));
        int bi = Math.Max(0, Math.Min(255, (int)Math.Round(b * 255.0)));
        return string.Format("#{0:X2}{1:X2}{2:X2}", ri, gi, bi);
    }

    class HueBucket
    {
        public int Index;
        public double Weight;
        public double SinSum;
        public double CosSum;
        public double SatSum;
        public double LightSum;
    }

    static string[] ExtractAuroraPalette(byte[] imageBytes)
    {
        const int BUCKETS = 24;
        var buckets = new HueBucket[BUCKETS];
        for (int i = 0; i < BUCKETS; i++) buckets[i] = new HueBucket { Index = i };

        double grayWeight = 0, grayLight = 0;

        using (var ms = new MemoryStream(imageBytes))
        using (var bmp = new Bitmap(ms))
        using (var small = new Bitmap(bmp, 36, 36))
        {
            for (int y = 0; y < 36; y++)
            {
                for (int x = 0; x < 36; x++)
                {
                    var px = small.GetPixel(x, y);
                    double h, s, l;
                    RgbToHsl(px.R, px.G, px.B, out h, out s, out l);

                    // Downweight extreme black/white borders
                    double lBell = 1.0 - Math.Abs(l - 0.50) * 1.65;
                    if (lBell < 0.08) lBell = 0.08;

                    if (s < 0.09)
                    {
                        grayWeight += lBell;
                        grayLight += l * lBell;
                        continue;
                    }

                    double w = (0.12 + Math.Pow(s, 1.45) * 1.8) * lBell;
                    int bi = (int)(h * BUCKETS) % BUCKETS;
                    var bk = buckets[bi];
                    double rad = h * Math.PI * 2.0;
                    bk.Weight += w;
                    bk.SinSum += Math.Sin(rad) * w;
                    bk.CosSum += Math.Cos(rad) * w;
                    bk.SatSum += s * w;
                    bk.LightSum += l * w;
                }
            }
        }

        var sorted = new List<HueBucket>(buckets);
        sorted.Sort((a, b) => b.Weight.CompareTo(a.Weight));

        // Handle monochrome / near-monochrome covers gracefully
        if (sorted[0].Weight < 2.0)
        {
            double avgL = grayWeight > 0 ? grayLight / grayWeight : 0.45;
            double baseL = Math.Max(0.46, Math.Min(0.68, avgL + 0.16));
            return new[]
            {
                HslToHex(0.60, 0.26, baseL),
                HslToHex(0.66, 0.30, Math.Min(0.72, baseL + 0.06)),
                HslToHex(0.54, 0.22, Math.Max(0.40, baseL - 0.05))
            };
        }

        var picked = new List<HueBucket>();
        picked.Add(sorted[0]);

        foreach (var cand in sorted)
        {
            if (picked.Count >= 3) break;
            if (cand.Weight < sorted[0].Weight * 0.10) break;
            bool farEnough = true;
            foreach (var p in picked)
            {
                int diff = Math.Abs(cand.Index - p.Index);
                diff = Math.Min(diff, BUCKETS - diff);
                if (diff < 2) { farEnough = false; break; }
            }
            if (farEnough) picked.Add(cand);
        }

        Func<HueBucket, double[]> toHsl = (bk) =>
        {
            double h = Math.Atan2(bk.SinSum, bk.CosSum) / (Math.PI * 2.0);
            if (h < 0) h += 1.0;
            double s = bk.SatSum / Math.Max(1e-6, bk.Weight);
            double l = bk.LightSum / Math.Max(1e-6, bk.Weight);
            // Lift dark/muted album covers into luminous soft aurora range
            double sClamped = Math.Max(0.42, Math.Min(0.86, s * 1.15 + 0.08));
            double lClamped = Math.Max(0.46, Math.Min(0.68, l * 0.72 + 0.22));
            return new[] { h, sClamped, lClamped };
        };

        double[] h1 = toHsl(picked[0]);
        double[] h2 = picked.Count >= 2 ? toHsl(picked[1]) : new[] { (h1[0] + 0.09) % 1.0, Math.Min(0.88, h1[1] * 1.04), Math.Min(0.70, h1[2] + 0.05) };
        double[] h3 = picked.Count >= 3 ? toHsl(picked[2]) : new[] { (h1[0] + 0.91) % 1.0, Math.Max(0.38, h1[1] * 0.92), Math.Max(0.44, h1[2] - 0.04) };

        return new[]
        {
            HslToHex(h1[0], h1[1], h1[2]),
            HslToHex(h2[0], h2[1], h2[2]),
            HslToHex(h3[0], h3[1], h3[2])
        };
    }

    // ── QQ Music Process Discovery ───────────────────────────────────────
    static uint FindQqMusicPid()
    {
        try
        {
            var procs = Process.GetProcessesByName("QQMusic");
            uint fallback = 0;
            foreach (var p in procs)
            {
                try
                {
                    if (fallback == 0) fallback = (uint)p.Id;
                    if (p.MainWindowHandle != IntPtr.Zero)
                    {
                        uint id = (uint)p.Id;
                        foreach (var x in procs) x.Dispose();
                        return id;
                    }
                }
                catch { }
            }
            foreach (var x in procs) x.Dispose();
            return fallback;
        }
        catch { return 0; }
    }

    // ── SMTC Thread ──────────────────────────────────────────────────────
    static void BindQqSession(GlobalSystemMediaTransportControlsSession session)
    {
        if (_qqSession == session) return;
        if (_qqSession != null)
        {
            try
            {
                _qqSession.PlaybackInfoChanged -= OnSessionChanged;
                _qqSession.MediaPropertiesChanged -= OnSessionChanged;
            }
            catch { }
        }
        _qqSession = session;
        if (_qqSession != null)
        {
            try
            {
                _qqSession.PlaybackInfoChanged += OnSessionChanged;
                _qqSession.MediaPropertiesChanged += OnSessionChanged;
            }
            catch { }
        }
    }

    static void OnSessionChanged(GlobalSystemMediaTransportControlsSession sender, object args)
    {
        _smtcRefreshEvent.Set();
    }

    static void OnSessionsChanged(GlobalSystemMediaTransportControlsSessionManager sender, SessionsChangedEventArgs args)
    {
        _smtcRefreshEvent.Set();
    }

    static void RefreshSmtcState(bool forceEmit = false)
    {
        try
        {
            if (_smtcMgr == null)
            {
                _smtcMgr = WaitOp(GlobalSystemMediaTransportControlsSessionManager.RequestAsync());
                _smtcMgr.SessionsChanged += OnSessionsChanged;
            }

            GlobalSystemMediaTransportControlsSession matched = null;
            var sessions = _smtcMgr.GetSessions();
            foreach (var s in sessions)
            {
                string appId = s.SourceAppUserModelId ?? "";
                if (appId.IndexOf("QQMusic", StringComparison.OrdinalIgnoreCase) >= 0)
                {
                    matched = s;
                    break;
                }
            }

            BindQqSession(matched);

            if (matched == null)
            {
                _isPlaying = false;
                _targetPid = 0;
                if (_lastPlaying || forceEmit || _lastTrackKey != "")
                {
                    _lastPlaying = false;
                    _lastTrackKey = "";
                    _lastThumbSig = "";
                    EmitLine("{\"type\":\"track\",\"playing\":false,\"title\":\"\",\"artist\":\"\",\"album\":\"\",\"colors\":[\"#4F8BFF\",\"#8B5CF6\",\"#38BDF8\"],\"hasThumb\":false}");
                }
                return;
            }

            var info = matched.GetPlaybackInfo();
            bool playing = info != null && info.PlaybackStatus == GlobalSystemMediaTransportControlsSessionPlaybackStatus.Playing;
            var props = WaitOp(matched.TryGetMediaPropertiesAsync());
            string title = props != null ? (props.Title ?? "") : "";
            string artist = props != null ? (props.Artist ?? "") : "";
            string album = props != null ? (props.AlbumTitle ?? "") : "";
            string trackKey = title + "\u001f" + artist + "\u001f" + album;

            bool trackChanged = trackKey != _lastTrackKey;
            bool playingChanged = playing != _lastPlaying;

            _targetPid = playing ? FindQqMusicPid() : 0;
            _isPlaying = playing;

            // Always inspect thumbnail while playing (QQ Music often updates cover asynchronously after title changes)
            bool hasThumb = false;
            bool thumbChanged = false;
            if ((playing || trackChanged || forceEmit) && props != null && props.Thumbnail != null)
            {
                try
                {
                    var rtStream = WaitOp(props.Thumbnail.OpenReadAsync());
                    uint size = (uint)rtStream.Size;
                    if (size > 0 && size < 8 * 1024 * 1024)
                    {
                        var reader = new DataReader(rtStream.GetInputStreamAt(0));
                        uint loaded = WaitOp(reader.LoadAsync(size));
                        byte[] bytes = new byte[loaded];
                        reader.ReadBytes(bytes);
                        reader.Dispose();
                        hasThumb = true;
                        string sig = ComputeThumbSig(bytes);
                        if (sig != _lastThumbSig)
                        {
                            _lastThumbSig = sig;
                            _lastColors = ExtractAuroraPalette(bytes);
                            thumbChanged = true;
                        }
                    }
                    rtStream.Dispose();
                }
                catch { }
            }

            if (trackChanged)
            {
                ScheduleDelayedRefresh(600);
                ScheduleDelayedRefresh(1500);
            }

            if (!trackChanged && !playingChanged && !thumbChanged && !forceEmit) return;

            _lastTrackKey = trackKey;
            _lastPlaying = playing;

            string json = string.Format(
                CultureInfo.InvariantCulture,
                "{{\"type\":\"track\",\"playing\":{0},\"title\":\"{1}\",\"artist\":\"{2}\",\"album\":\"{3}\",\"colors\":[\"{4}\",\"{5}\",\"{6}\"],\"hasThumb\":{7},\"pid\":{8}}}",
                playing ? "true" : "false",
                JsonEsc(title),
                JsonEsc(artist),
                JsonEsc(album),
                _lastColors[0], _lastColors[1], _lastColors[2],
                hasThumb ? "true" : "false",
                _targetPid
            );
            EmitLine(json);
        }
        catch (Exception ex)
        {
            EmitLine("{\"type\":\"error\",\"scope\":\"smtc\",\"msg\":\"" + JsonEsc(ex.Message) + "\"}");
        }
    }

    // ── WASAPI Audio Worker Thread ───────────────────────────────────────
    static void AudioLoop()
    {
        while (_running)
        {
            if (!_isPlaying || _targetPid == 0)
            {
                Thread.Sleep(180);
                continue;
            }

            uint activePid = _targetPid;
            IAudioClient client = null;
            IAudioCaptureClient cap = null;
            IntPtr blobPtr = IntPtr.Zero;

            try
            {
                var actParams = new AUDIOCLIENT_ACTIVATION_PARAMS
                {
                    ActivationType = AUDIOCLIENT_ACTIVATION_TYPE_PROCESS_LOOPBACK,
                    ProcessLoopbackParams = new AUDIOCLIENT_PROCESS_LOOPBACK_PARAMS
                    {
                        TargetProcessId = activePid,
                        ProcessLoopbackMode = PROCESS_LOOPBACK_MODE_INCLUDE_TARGET_PROCESS_TREE
                    }
                };
                int blobSize = Marshal.SizeOf(typeof(AUDIOCLIENT_ACTIVATION_PARAMS));
                blobPtr = Marshal.AllocHGlobal(blobSize);
                Marshal.StructureToPtr(actParams, blobPtr, false);

                var pv = new PROPVARIANT_BLOB
                {
                    vt = VT_BLOB,
                    cbSize = (uint)blobSize,
                    pBlobData = blobPtr
                };

                var handler = new CompletionHandler();
                Guid iidAudioClient = new Guid("1CB9AD4C-DBFA-4c32-B178-C2F568A703B2");
                IActivateAudioInterfaceAsyncOperation op;
                ActivateAudioInterfaceAsync(VIRTUAL_AUDIO_DEVICE_PROCESS_LOOPBACK, iidAudioClient, ref pv, handler, out op);

                if (!handler.Done.Wait(3000) || handler.ResultHr != 0 || handler.InterfaceObj == null)
                {
                    Thread.Sleep(800);
                    continue;
                }

                client = (IAudioClient)handler.InterfaceObj;
                var wfx = new WAVEFORMATEX
                {
                    wFormatTag = 3, // IEEE_FLOAT
                    nChannels = 2,
                    nSamplesPerSec = 48000,
                    wBitsPerSample = 32,
                    nBlockAlign = 8,
                    nAvgBytesPerSec = 48000 * 8,
                    cbSize = 0
                };
                IntPtr wfxPtr = Marshal.AllocHGlobal(Marshal.SizeOf(wfx));
                Marshal.StructureToPtr(wfx, wfxPtr, false);
                int hr = client.Initialize(AUDCLNT_SHAREMODE_SHARED, AUDCLNT_STREAMFLAGS_LOOPBACK, 200000, 0, wfxPtr, IntPtr.Zero);
                Marshal.FreeHGlobal(wfxPtr);
                if (hr != 0) { Thread.Sleep(800); continue; }

                Guid iidCapture = new Guid("C8ADBD64-E71E-48a0-A4DE-185C395CD317");
                object capObj;
                hr = client.GetService(ref iidCapture, out capObj);
                if (hr != 0 || capObj == null) { Thread.Sleep(800); continue; }
                cap = (IAudioCaptureClient)capObj;

                hr = client.Start();
                if (hr != 0) { Thread.Sleep(800); continue; }

                // 3-band 1-pole crossover states (48kHz)
                const double ALPHA_LOW = 0.023;  // ~180Hz
                const double ALPHA_MID = 0.24;   // ~2200Hz
                double lpLow = 0, lpMid = 0;

                // Soft AGC & smoothing states
                double agcPeak = 0.006;
                double smBass = 0, smMid = 0, smTreble = 0, smEnergy = 0, bassSlow = 0, smPulse = 0;
                int silentTicks = 0;

                float[] sampleBuf = new float[4096];
                var sw = Stopwatch.StartNew();
                long lastEmitMs = 0;

                double accLow = 0, accMid = 0, accHigh = 0, accAll = 0;
                int accSamples = 0;

                while (_running && _isPlaying && _targetPid == activePid)
                {
                    uint nextFrames;
                    hr = cap.GetNextPacketSize(out nextFrames);
                    if (hr != 0) break;

                    while (nextFrames > 0)
                    {
                        IntPtr dataPtr;
                        uint frames;
                        uint flags;
                        ulong devPos, qpcPos;
                        hr = cap.GetBuffer(out dataPtr, out frames, out flags, out devPos, out qpcPos);
                        if (hr != 0) break;

                        if ((flags & 0x2) == 0 && frames > 0)
                        {
                            int needed = (int)(frames * 2);
                            if (sampleBuf.Length < needed) sampleBuf = new float[needed];
                            Marshal.Copy(dataPtr, sampleBuf, 0, needed);

                            for (int i = 0; i < needed; i += 2)
                            {
                                double mono = (sampleBuf[i] + sampleBuf[i + 1]) * 0.5;
                                lpLow += ALPHA_LOW * (mono - lpLow);
                                lpMid += ALPHA_MID * (mono - lpMid);
                                double low = lpLow;
                                double mid = lpMid - lpLow;
                                double high = mono - lpMid;

                                accLow += low * low;
                                accMid += mid * mid;
                                accHigh += high * high;
                                accAll += mono * mono;
                                accSamples++;
                            }
                        }

                        cap.ReleaseBuffer(frames);
                        hr = cap.GetNextPacketSize(out nextFrames);
                        if (hr != 0) break;
                    }

                    long nowMs = sw.ElapsedMilliseconds;
                    if (nowMs - lastEmitMs >= 33) // ~30 Hz
                    {
                        lastEmitMs = nowMs;
                        double rLow = accSamples > 0 ? Math.Sqrt(accLow / accSamples) : 0;
                        double rMid = accSamples > 0 ? Math.Sqrt(accMid / accSamples) : 0;
                        double rHigh = accSamples > 0 ? Math.Sqrt(accHigh / accSamples) : 0;
                        double rAll = accSamples > 0 ? Math.Sqrt(accAll / accSamples) : 0;
                        accLow = accMid = accHigh = accAll = 0;
                        accSamples = 0;

                        if (rAll < 0.0004)
                        {
                            silentTicks++;
                        }
                        else
                        {
                            silentTicks = 0;
                        }

                        // Adaptive Gain Control: fast attack, gentle decay (~3s)
                        double peakSample = Math.Max(rAll, Math.Max(rLow * 1.15, rMid * 0.95));
                        if (peakSample > agcPeak)
                            agcPeak = agcPeak * 0.70 + peakSample * 0.30;
                        else
                            agcPeak = Math.Max(0.0025, agcPeak * 0.985);

                        double normBass = Math.Min(1.0, (rLow / agcPeak) * 0.95);
                        double normMid = Math.Min(1.0, (rMid / agcPeak) * 1.05);
                        double normTreble = Math.Min(1.0, (rHigh / agcPeak) * 1.35);
                        double normEnergy = Math.Min(1.0, (rAll / agcPeak) * 0.92);

                        // Soft aurora envelope (gentle rise, velvety release)
                        smBass = normBass > smBass ? smBass * 0.45 + normBass * 0.55 : smBass * 0.84 + normBass * 0.16;
                        smMid = normMid > smMid ? smMid * 0.50 + normMid * 0.50 : smMid * 0.86 + normMid * 0.14;
                        smTreble = normTreble > smTreble ? smTreble * 0.55 + normTreble * 0.45 : smTreble * 0.85 + normTreble * 0.15;
                        smEnergy = normEnergy > smEnergy ? smEnergy * 0.48 + normEnergy * 0.52 : smEnergy * 0.86 + normEnergy * 0.14;

                        bassSlow = bassSlow * 0.92 + smBass * 0.08;
                        double rawPulse = Math.Max(0.0, Math.Min(1.0, (smBass - bassSlow * 1.08) * 2.4));
                        smPulse = rawPulse > smPulse ? smPulse * 0.40 + rawPulse * 0.60 : smPulse * 0.84 + rawPulse * 0.16;

                        if (silentTicks <= 45) // Stop emitting after ~1.5s of silence
                        {
                            EmitLine("{\"type\":\"audio\",\"b\":" + smBass.ToString("F3", CultureInfo.InvariantCulture)
                                + ",\"m\":" + smMid.ToString("F3", CultureInfo.InvariantCulture)
                                + ",\"t\":" + smTreble.ToString("F3", CultureInfo.InvariantCulture)
                                + ",\"e\":" + smEnergy.ToString("F3", CultureInfo.InvariantCulture)
                                + ",\"p\":" + smPulse.ToString("F3", CultureInfo.InvariantCulture) + "}");
                        }
                    }

                    Thread.Sleep(12);
                }

                try { client.Stop(); } catch { }
            }
            catch
            {
                Thread.Sleep(800);
            }
            finally
            {
                if (cap != null) { try { Marshal.ReleaseComObject(cap); } catch { } }
                if (client != null) { try { Marshal.ReleaseComObject(client); } catch { } }
                if (blobPtr != IntPtr.Zero) Marshal.FreeHGlobal(blobPtr);
            }
        }
    }

    [MTAThread]
    static int Main()
    {
        Console.OutputEncoding = new UTF8Encoding(false);
        Console.CancelKeyPress += (s, e) => { _running = false; e.Cancel = true; _smtcRefreshEvent.Set(); };

        // Watch stdin EOF so helper exits cleanly if parent sidecar terminates
        var stdinWatch = new Thread(() =>
        {
            try { while (Console.In.ReadLine() != null) { } } catch { }
            _running = false;
            _smtcRefreshEvent.Set();
        }) { IsBackground = true };
        stdinWatch.Start();

        var audioThread = new Thread(AudioLoop) { IsBackground = true };
        audioThread.SetApartmentState(ApartmentState.MTA);
        audioThread.Start();

        EmitLine("{\"type\":\"ready\",\"app\":\"QQMusic.exe\"}");
        RefreshSmtcState(true);

        while (_running)
        {
            _smtcRefreshEvent.WaitOne(2000);
            if (!_running) break;
            RefreshSmtcState(false);
        }

        return 0;
    }
}
