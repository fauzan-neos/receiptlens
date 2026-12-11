Add-Type -AssemblyName System.Drawing

$outDir = "D:\fauzan\project\hackathon\receiptlens\scripts\eval-samples"
New-Item -ItemType Directory -Force -Path $outDir | Out-Null

function New-EvalPng {
    param(
        [string]$Path,
        [string[]]$Lines,
        [int]$Width = 540,
        [int]$Height = 640,
        [string]$FontName = "Consolas",
        [float]$RotateDeg = 0,
        [bool]$LowContrast = $false,
        [bool]$DarkHeader = $false,
        [string]$HeaderText = ""
    )

    $bmp = New-Object System.Drawing.Bitmap($Width, $Height)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit

    $bgColor = if ($LowContrast) { [System.Drawing.Color]::FromArgb(228, 224, 214) } else { [System.Drawing.Color]::FromArgb(252, 250, 245) }
    $fgColor = if ($LowContrast) { [System.Drawing.Color]::FromArgb(115, 112, 108) } else { [System.Drawing.Color]::FromArgb(25, 28, 34) }
    $g.Clear($bgColor)

    if ($RotateDeg -ne 0) {
        $g.TranslateTransform($Width / 2, $Height / 2)
        $g.RotateTransform($RotateDeg)
        $g.TranslateTransform(-$Width / 2, -$Height / 2)
    }

    if ($DarkHeader) {
        $hdrBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(15, 23, 42))
        $g.FillRectangle($hdrBrush, 0, 0, $Width, 72)
        $hdrFont = New-Object System.Drawing.Font("Segoe UI", 16, [System.Drawing.FontStyle]::Bold)
        $whiteBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::White)
        $g.DrawString($HeaderText, $hdrFont, $whiteBrush, 28, 22)
        $y = 94
    } else {
        $pen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(210, 205, 195), 2)
        $g.DrawRectangle($pen, 14, 14, $Width - 28, $Height - 28)
        $y = 38
    }

    $fontTitle = New-Object System.Drawing.Font($FontName, 15, [System.Drawing.FontStyle]::Bold)
    $fontBody = New-Object System.Drawing.Font($FontName, 11.5, [System.Drawing.FontStyle]::Regular)
    $fontBold = New-Object System.Drawing.Font($FontName, 12.5, [System.Drawing.FontStyle]::Bold)
    $brush = New-Object System.Drawing.SolidBrush($fgColor)

    foreach ($line in $Lines) {
        if ($line.StartsWith("#")) {
            $g.DrawString($line.Substring(1), $fontTitle, $brush, 32, $y)
            $y += 34
        } elseif ($line.StartsWith("*")) {
            $g.DrawString($line.Substring(1), $fontBold, $brush, 32, $y)
            $y += 28
        } else {
            $g.DrawString($line, $fontBody, $brush, 32, $y)
            $y += 24
        }
    }

    $g.Dispose()
    $bmp.Save($Path, [System.Drawing.Imaging.ImageFormat]::Png)
    $bmp.Dispose()
}

# 01: Japanese Kanji / Kana receipt (JPY)
New-EvalPng -Path "$outDir\01-kanji-ramen-jp.png" -FontName "Meiryo" -Height 560 -Lines @(
    "#一蘭 渋谷店 (ICHIRAN)",
    "東京都渋谷区神南1-22-7",
    "領収書",
    "----------------------------------",
    "日付: 2025年03月14日 19:30",
    "伝票番号: 00419",
    "----------------------------------",
    "天然とんこつラーメン      ¥1,080",
    "替玉                      ¥210",
    "----------------------------------",
    "小計                      ¥1,290",
    "消費税 (10%)                ¥129",
    "==================================",
    "*合計 (税込)              ¥1,419",
    "==================================",
    "ありがとうございました"
)

# 02: Indonesian thermal receipt with dot thousands separator (IDR)
New-EvalPng -Path "$outDir\02-indonesian-dots-id.png" -Height 560 -Lines @(
    "#GRAMEDIA GRAND INDONESIA",
    "Jl. MH Thamrin No. 1, Jakarta Pusat",
    "STRUK PENJUALAN",
    "--------------------------------------",
    "Tanggal : 19/03/2025  15:10 WIB",
    "No Struk: GRM-99201",
    "--------------------------------------",
    "Keyboard Mekanik Keychron  Rp 1.050.000",
    "Buku Clean Architecture    Rp   200.000",
    "--------------------------------------",
    "Subtotal                   Rp 1.250.000",
    "PPN 11%                    Rp   137.500",
    "======================================",
    "*TOTAL BAYAR               Rp 1.387.500",
    "======================================",
    "Metode: Kartu Debit BCA"
)

# 03: German receipt with European comma decimals and umlauts (EUR)
New-EvalPng -Path "$outDir\03-german-comma-de.png" -FontName "Segoe UI" -Height 560 -Lines @(
    "#Bäckerei Müller Berlin",
    "Friedrichstraße 88, 10117 Berlin",
    "KASSENBON",
    "--------------------------------------",
    "Datum: 17.03.2025   09:15",
    "Beleg-Nr: DE-4418",
    "--------------------------------------",
    "2x Cappuccino Groß             8,40 €",
    "1x Laugenbrezel                2,60 €",
    "1x Käsekuchen                  3,50 €",
    "--------------------------------------",
    "Netto                         12,18 €",
    "MwSt 19%                       2,32 €",
    "======================================",
    "*SUMME EUR                    14,50 €",
    "======================================",
    "EC-Karte bezahlt. Vielen Dank!"
)

# 04: Non-ECB currency (VND - Vietnamese Dong) to test fallback historical FX API
New-EvalPng -Path "$outDir\04-vietnam-non-ecb-vnd.png" -Height 520 -Lines @(
    "#PHO THIN 13 LO DUC HANOI",
    "13 Lo Duc, Hai Ba Trung, Ha Noi",
    "HOA DON THANH TOAN",
    "--------------------------------------",
    "Date: 2025-03-20  12:30",
    "--------------------------------------",
    "2x Pho Bo Tai Lan         180.000 VND",
    "2x Tra Da                  20.000 VND",
    "1x Quay Gion               35.000 VND",
    "--------------------------------------",
    "VAT (8%)                   18.800 VND",
    "======================================",
    "*TONG CONG (VND)          253.800 VND",
    "======================================",
    "Cam on quy khach!"
)

# 05: Weekend receipt date (Sunday 2025-03-16) in GBP
New-EvalPng -Path "$outDir\05-weekend-fx-gbp.png" -Height 520 -Lines @(
    "#PRET A MANGER LONDON",
    "42 Victoria Street, London SW1H",
    "VAT Receipt #UK-7721",
    "--------------------------------------",
    "Date: 16/03/2025 (Sun) 11:20",
    "--------------------------------------",
    "Chicken Avocado Sandwich    GBP  6.95",
    "Flat White Coffee           GBP  3.85",
    "Tomato Soup                 GBP  5.60",
    "--------------------------------------",
    "Subtotal                    GBP 16.40",
    "VAT (Included)              GBP  2.73",
    "======================================",
    "*TOTAL PAID (GBP)           GBP 16.40",
    "======================================",
    "Contactless Visa"
)

# 06: US restaurant receipt with coupon discount AND tip
New-EvalPng -Path "$outDir\06-discount-and-tip-us.png" -Height 600 -Lines @(
    "#NOODLE BAR SAN FRANCISCO",
    "510 Valencia St, San Francisco, CA",
    "--------------------------------------",
    "Date: 2025-03-19  19:50",
    "Server: Maya  Table: 7",
    "--------------------------------------",
    "Spicy Dan Dan Noodles       $ 24.00",
    "Crispy Pork Dumplings       $ 16.00",
    "Promo Discount (-$5)        -$ 5.00",
    "--------------------------------------",
    "Subtotal                    $ 35.00",
    "Sales Tax (9%)              $  3.15",
    "Tip (Gratuity)              $  8.00",
    "======================================",
    "*GRAND TOTAL (USD)          $ 46.15",
    "======================================",
    "AMEX **** 1004"
)

# 07: Zero-tax Singapore transport receipt (SGD)
New-EvalPng -Path "$outDir\07-zero-tax-sgd.png" -Height 480 -Lines @(
    "#COMFORTDELGRO TAXI SG",
    "Singapore Street Hail Receipt",
    "--------------------------------------",
    "Date: 2025-03-19  08:12 SGT",
    "From: Changi Airport T3",
    "To: Marina Bay Sands",
    "--------------------------------------",
    "Metered Fare                SGD 21.40",
    "Airport Surcharge           SGD  8.00",
    "======================================",
    "*TOTAL FARE (SGD)           SGD 29.40",
    "======================================",
    "Paid by Mastercard"
)

# 09: Tilted & low-contrast thermal photo (USD)
New-EvalPng -Path "$outDir\09-tilted-lowcontrast-usd.png" -RotateDeg 5.5 -LowContrast $true -Height 560 -Width 580 -Lines @(
    "#TARGET EXPRESS CHICAGO",
    "1 S State St, Chicago, IL",
    "------------------------------------",
    "Date: 03/23/2025  14:05",
    "------------------------------------",
    "USB-C Charging Cable        $ 19.99",
    "AA Batteries 8-Pack         $ 11.49",
    "------------------------------------",
    "Subtotal                    $ 31.48",
    "IL Tax (10.25%)             $  3.23",
    "====================================",
    "*TOTAL (USD)                $ 34.71",
    "===================================="
)

# 10: Online ride-hailing screenshot layout (USD)
New-EvalPng -Path "$outDir\10-online-order-screenshot.png" -DarkHeader $true -HeaderText "Uber Trip Receipt" -FontName "Segoe UI" -Height 560 -Lines @(
    "Thanks for riding with Uber, Fauzan",
    "Date: March 25, 2025  07:45 AM",
    "Pickup: Downtown Austin, TX",
    "Dropoff: AUS Airport Terminal",
    "--------------------------------------",
    "Trip Fare                      $ 21.50",
    "Booking Fee                    $  3.80",
    "Airport Toll                   $  2.50",
    "--------------------------------------",
    "*Total Charged (USD)           $ 27.80",
    "Payment: Visa ending in 9912",
    "Category: Airport Transport"
)

# 11: Content duplicate of 03-german-comma-de.png (different image layout/hash, same merchant/date/total/currency)
New-EvalPng -Path "$outDir\11-content-duplicate-de.png" -FontName "Consolas" -Height 520 -Width 500 -Lines @(
    "#Bäckerei Müller Berlin",
    "Rechnungskopie / Copy",
    "Datum: 2025-03-17",
    "------------------------------------",
    "2x Cappuccino Gross          8,40 EUR",
    "1x Laugenbrezel              2,60 EUR",
    "1x Kaesekuchen               3,50 EUR",
    "MwSt 19%: 2,32 EUR",
    "====================================",
    "*GESAMT (EUR)               14,50 EUR"
)

# 12: Adversarial non-receipt image (team notes, NOT a receipt)
New-EvalPng -Path "$outDir\12-not-a-receipt.png" -DarkHeader $true -HeaderText "Monday Standup Notes" -FontName "Segoe UI" -Height 480 -Lines @(
    "Sprint 14 Planning Agenda",
    "--------------------------------------",
    "1. Review onboarding flow metrics",
    "2. Fix dark mode toggle on mobile",
    "3. Prepare Q2 roadmap slides",
    "4. Assign QA owners for release 2.1",
    "--------------------------------------",
    "Next meeting: Wednesday 10:00 AM",
    "Attendees: Alice, Bob, Charlie"
)

Write-Output "Generated 11 eval PNG samples successfully."
