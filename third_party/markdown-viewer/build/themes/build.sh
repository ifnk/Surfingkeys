#!/bin/bash
set -e

# set current working directory to directory of the shell script
cd "$(dirname "$0")"

# before
npm ci 2> /dev/null || npm i
cleanrmd_dir=$(mktemp -d)
trap 'rm -rf "$cleanrmd_dir"' EXIT
curl --fail --silent --show-error --location --connect-timeout 15 --speed-limit 1 --speed-time 30 \
  https://codeload.github.com/gadenbuie/cleanrmd/tar.gz/refs/tags/v0.1.0 \
  --output "$cleanrmd_dir/cleanrmd.tar.gz"
tar -xzf "$cleanrmd_dir/cleanrmd.tar.gz" -C "$cleanrmd_dir" --strip-components=1
mkdir -p ../../themes

# minify

# github
npx csso --input node_modules/github-markdown-css/github-markdown-light.css --output ../../themes/github.css
npx csso --input node_modules/github-markdown-css/github-markdown-dark.css --output ../../themes/github-dark.css

# themes
npx csso --input "${cleanrmd_dir}/inst/resources/almond/almond.css" --output ../../themes/almond.css
npx csso --input "${cleanrmd_dir}/inst/resources/awsm.css/awsm.css" --output ../../themes/awsm.css
npx csso --input "${cleanrmd_dir}/inst/resources/axist/axist.css" --output ../../themes/axist.css
npx csso --input "${cleanrmd_dir}/inst/resources/bamboo/bamboo.css" --output ../../themes/bamboo.css
npx csso --input "${cleanrmd_dir}/inst/resources/bullframe/bullframe.css" --output ../../themes/bullframe.css
npx csso --input "${cleanrmd_dir}/inst/resources/holiday/holiday.css" --output ../../themes/holiday.css
npx csso --input "${cleanrmd_dir}/inst/resources/kacit/kacit.css" --output ../../themes/kacit.css
npx csso --input "${cleanrmd_dir}/inst/resources/latex.css/latex.css" --output ../../themes/latex.css
# npx csso --input "${cleanrmd_dir}/inst/resources/markdown-air/markdown-air.css" --output ../../themes/air.css
npx csso --input "${cleanrmd_dir}/inst/resources/markdown-modest/markdown-modest.css" --output ../../themes/modest.css
npx csso --input "${cleanrmd_dir}/inst/resources/markdown-retro/markdown-retro.css" --output ../../themes/retro.css
# npx csso --input "${cleanrmd_dir}/inst/resources/markdown-splendor/markdown-splendor.css" --output ../../themes/splendor.css
npx csso --input "${cleanrmd_dir}/inst/resources/marx/marx.css" --output ../../themes/marx.css
npx csso --input "${cleanrmd_dir}/inst/resources/minicss/minicss.css" --output ../../themes/mini.css
npx csso --input "${cleanrmd_dir}/inst/resources/new.css/new.css" --output ../../themes/new.css
npx csso --input "${cleanrmd_dir}/inst/resources/no-class/no-class.css" --output ../../themes/no-class.css
npx csso --input "${cleanrmd_dir}/inst/resources/picocss/pico.css" --output ../../themes/pico.css
npx csso --input "${cleanrmd_dir}/inst/resources/sakura/sakura.css" --output ../../themes/sakura.css
npx csso --input "${cleanrmd_dir}/inst/resources/sakura-vader/sakura-vader.css" --output ../../themes/sakura-vader.css
npx csso --input "${cleanrmd_dir}/inst/resources/semantic/semantic.css" --output ../../themes/semantic.css
npx csso --input "${cleanrmd_dir}/inst/resources/simplecss/simple.css" --output ../../themes/simple.css
npx csso --input "${cleanrmd_dir}/inst/resources/style-sans/style-sans.css" --output ../../themes/style-sans.css
npx csso --input "${cleanrmd_dir}/inst/resources/style-serif/style-serif.css" --output ../../themes/style-serif.css
npx csso --input "${cleanrmd_dir}/inst/resources/stylize/stylize.css" --output ../../themes/stylize.css
npx csso --input "${cleanrmd_dir}/inst/resources/superstylin/superstylin.css" --output ../../themes/superstylin.css
npx csso --input "${cleanrmd_dir}/inst/resources/tacit/tacit.css" --output ../../themes/tacit.css
npx csso --input "${cleanrmd_dir}/inst/resources/vanilla/vanilla.css" --output ../../themes/vanilla.css
npx csso --input "${cleanrmd_dir}/inst/resources/water/water.css" --output ../../themes/water.css
npx csso --input "${cleanrmd_dir}/inst/resources/water-dark/water-dark.css" --output ../../themes/water-dark.css
npx csso --input "${cleanrmd_dir}/inst/resources/writ/writ.css" --output ../../themes/writ.css

# after
rm -rf node_modules/

node fix-themes.js
