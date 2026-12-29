require 'nokogiri'
require 'pathname'

def check(condition, message)
  raise message unless condition
end

stylesheet = '/assets/vendor/fontawesome/7.3.1/css/all.min.css'
theme = Gem::Specification.find_by_name('minimal-mistakes-jekyll').full_gem_path
upstream_head = File.read(File.join(theme, '_includes/head.html'))
upstream_font_url = 'https://cdn.jsdelivr.net/npm/@fortawesome/fontawesome-free@latest/css/all.min.css'
check(upstream_head.scan(upstream_font_url).length == 2, 'Theme Font Awesome integration changed; review the head override')
check(File.read('_includes/head.html') == upstream_head.gsub(upstream_font_url, "{{ '#{stylesheet}' | relative_url }}"),
      'Head override differs from the theme beyond the local Font Awesome URLs')
site = Pathname.new('_site').expand_path
css_file = site.join(stylesheet.delete_prefix('/'))
pages = Dir.glob('_site/**/*.{html,aspx}')
check(!pages.empty?, 'No generated HTML; run npm run build first')
themed_pages = 0
icon_classes = []

pages.each do |file|
  html = File.read(file)
  page = Nokogiri::HTML(html)
  resources = page.css('[src], link[href]').flat_map { |node| [node['src'], node['href']].compact }
  check(resources.none? { |url| url.match?(%r{(?:cdn\.jsdelivr\.net|linkhelp\.clients\.google\.com)}i) },
        "Removed CDN/Google helper resource remains: #{file}")
  check(!html.include?('GOOG_FIXURL_'), "Google fixurl configuration remains: #{file}")
  page.css('img[src]').each do |image|
    check(!image['src'].match?(%r{\A(?:https?:)?//}i), "External image in #{file}: #{image['src']}")
  end

  font_links = page.css('link[href]').select { |node| node['href'].match?(/fontawesome|fortawesome/i) }
  check(font_links.all? { |node| node['href'] == stylesheet }, "Unexpected Font Awesome URL: #{file}")
  next unless page.at_css('link[href="/assets/css/main.css"]')

  themed_pages += 1
  check(font_links.length == 2, "Expected preload and noscript Font Awesome links: #{file}")
  preload = font_links.find { |node| node['rel'] == 'preload' }
  fallback = font_links.find { |node| node['rel'] == 'stylesheet' && node.ancestors('noscript').any? }
  check(preload && preload['as'] == 'style' && preload['onload'].to_s.include?("this.rel='stylesheet'") && fallback,
        "Missing Font Awesome preload/onload or noscript fallback: #{file}")
  page.css('[class]').each do |node|
    icon_classes.concat(node['class'].split.select { |name| name.start_with?('fa-') })
  end
end
check(themed_pages.positive?, 'No theme-rendered pages checked')

css = File.read(css_file)
check(css.include?('Font Awesome Free 7.3.1'), 'Font Awesome CSS version mismatch')
check(!css.match?(/@import\b/i), 'Font Awesome CSS must not import other stylesheets')
font_urls = css.scan(/url\(\s*['"]?([^\s'")]+)['"]?\s*\)/i).flatten.uniq
check(!font_urls.empty?, 'No Font Awesome font URLs found')
font_urls.each do |url|
  check(url.start_with?('../webfonts/') && url.end_with?('.woff2'), "Nonlocal/non-WOFF2 font URL: #{url}")
  font = css_file.dirname.join(url).cleanpath
  check(font.to_s.start_with?("#{site}/") && font.file?, "Missing published font: #{url}")
  check(File.binread(font, 4) == 'wOF2', "Invalid WOFF2 signature: #{url}")
end
license = File.read(site.join('assets/vendor/fontawesome/7.3.1/LICENSE.txt'))
check(license.include?('Font Awesome Free License') && license.include?('SIL OFL 1.1') && license.include?('MIT'),
      'Missing Font Awesome font/code license notices')
icon_classes.uniq.each do |name|
  check(css.match?(/\.#{Regexp.escape(name)}(?![\w-])/), "Unsupported rendered icon class: #{name}")
end

puts "Local assets passed: #{pages.length} HTML/redirect files, #{themed_pages} themed pages, #{font_urls.length} WOFF2 fonts, #{icon_classes.uniq.length} icon classes."
