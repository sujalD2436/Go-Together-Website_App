# AdSense on the website

The shared travel guide is a standalone content page. Its optional responsive display slot is disabled by default. It is absent from sign-in, booking, checkout, private messages, and account screens.

After Google approves the site and provides a publisher ID and display ad unit, set `ADSENSE_CLIENT_ID` (the `ca-pub-` ID) and `ADSENSE_SLOT_ID` (the numeric ad unit ID) when running `npm run build` in `web/`. Deploy the resulting `web/dist/` files. Keep both variables unset until approval. The source preview leaves ads disabled.

The page loads Google's ad script once when configured. It does not refresh ads on SPA navigation. If the script is blocked or no ad fills, the empty region is hidden. Google may still decline to serve ads.

Review [Google's program policies](https://support.google.com/adsense/answer/48182), [placement policies](https://support.google.com/adsense/answer/1346295), and [responsive display guidance](https://support.google.com/adsense/answer/9183362) before launch. Keep ads distinguishable from content and navigation, avoid overlap, and do not refresh them automatically. Review applicable consent requirements and arrange any required consent management before enabling ads.
