using System;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

internal static class DesktopWatch
{
    [StructLayout(LayoutKind.Sequential)]
    private struct POINT
    {
        public int X;
        public int Y;
    }

    [DllImport("user32.dll")]
    private static extern IntPtr GetForegroundWindow();

    [DllImport("user32.dll")]
    private static extern int GetClassName(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);

    [DllImport("user32.dll")]
    private static extern bool GetCursorPos(out POINT lpPoint);

    [DllImport("user32.dll")]
    private static extern short GetAsyncKeyState(int vKey);

    [DllImport("user32.dll")]
    private static extern IntPtr GetShellWindow();

    private static string ClassName(IntPtr hwnd)
    {
        if (hwnd == IntPtr.Zero) return "";
        var name = new StringBuilder(256);
        GetClassName(hwnd, name, 256);
        return name.ToString();
    }

    private static bool IsDesktopForeground()
    {
        IntPtr hwnd = GetForegroundWindow();
        if (hwnd == IntPtr.Zero) return true;
        string cls = ClassName(hwnd);
        if (cls == "Progman" || cls == "WorkerW") return true;
        return hwnd == GetShellWindow();
    }

    private static readonly int[] TypeKeys = BuildTypeKeys();
    private static readonly bool[] TypeWasDown = new bool[TypeKeys.Length];

    private static int[] BuildTypeKeys()
    {
        var keys = new System.Collections.Generic.List<int>();
        keys.Add(0x08);
        keys.Add(0x09);
        keys.Add(0x0D);
        keys.Add(0x20);
        for (int key = 0x30; key <= 0x39; key++) keys.Add(key);
        for (int key = 0x41; key <= 0x5A; key++) keys.Add(key);
        for (int key = 0x60; key <= 0x6F; key++) keys.Add(key);
        for (int key = 0xBA; key <= 0xC0; key++) keys.Add(key);
        for (int key = 0xDB; key <= 0xDE; key++) keys.Add(key);
        return keys.ToArray();
    }

    private static bool TypingEdge()
    {
        bool edge = false;
        for (int i = 0; i < TypeKeys.Length; i++)
        {
            bool down = (GetAsyncKeyState(TypeKeys[i]) & 0x8000) != 0;
            if (down && !TypeWasDown[i]) edge = true;
            TypeWasDown[i] = down;
        }
        return edge;
    }

    private static void Main()
    {
        Console.OutputEncoding = Encoding.ASCII;
        string last = "";
        int lastTypeTick = Environment.TickCount - 10000;
        while (true)
        {
            POINT pt;
            GetCursorPos(out pt);
            int down = (GetAsyncKeyState(0x01) & 0x8000) != 0 ? 1 : 0;
            if (TypingEdge()) lastTypeTick = Environment.TickCount;
            int typing = unchecked((uint)(Environment.TickCount - lastTypeTick)) < 750 ? 1 : 0;
            string mode = IsDesktopForeground() ? "desktop" : "app";
            string line = mode + " " + pt.X + " " + pt.Y + " " + down + " " + typing;
            if (line != last)
            {
                Console.WriteLine(line);
                Console.Out.Flush();
                last = line;
            }
            Thread.Sleep(16);
        }
    }
}
