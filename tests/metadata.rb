require 'csv'
require 'nokogiri'
require 'time'

# Check the production build against the preserved URL and feed inventory.
def check(condition, message)
  raise message unless condition
end

def xml(path)
  Nokogiri::XML(File.read(path)) { |config| config.strict.nonet }
end

origin = 'https://thomasfreudenberg.com'
baseline = CSV.read('docs/canonical-urls-baseline-2026-08-08.csv', headers: true)
retired = File.readlines('tests/retired-paths.txt', chomp: true)
baseline.delete_if { |row| retired.include?(row['path']) }
missing_previews = Hash.new(0)
baseline.each do |row|
  path = row['path']
  file = "_site#{path}#{'index.html' if path.end_with?('/')}"
  page = Nokogiri::HTML(File.read(file))
  canonical = page.css('link[rel="canonical"]')
  check(canonical.length == 1 && canonical.first['href'] == row['canonical_url'], "Canonical mismatch: #{path}")
  %w[og:title og:type og:locale og:site_name og:url].each do |property|
    nodes = page.css("meta[property='#{property}']")
    check(nodes.length == 1 && !nodes.first['content'].to_s.empty?, "Missing/duplicate #{property}: #{path}")
  end
  check(page.at_css('meta[property="og:url"]')['content'] == row['canonical_url'], "Open Graph URL mismatch: #{path}")
  %w[og:description og:image].each do |property|
    node = page.at_css("meta[property='#{property}']")
    missing_previews[property] += 1 if node.nil? || node['content'].to_s.strip.empty?
  end
  if page.at_css('meta[property="og:type"]')['content'] == 'article'
    published = page.at_css('meta[property="article:published_time"]')
    check(published && !published['content'].empty?, "Missing publication date: #{path}")
    Time.iso8601(published['content'])
  end
end

sitemap_ns = { 's' => 'http://www.sitemaps.org/schemas/sitemap/0.9' }
urls = xml('_site/sitemap.xml').xpath('//s:url/s:loc', sitemap_ns).map(&:text)
expected = xml('docs/baseline-assets/2026-08-08/sitemap.xml').xpath('//s:url/s:loc', sitemap_ns).map(&:text)
expected -= retired.map { |path| origin + path }
check(urls.sort == expected.sort, 'Sitemap URLs differ from baseline excluding retired paths')
check(urls.uniq.length == urls.length, 'Duplicate sitemap URLs')
check(urls.sort == baseline.map { |r| r['canonical_url'] }.reject { |u| u == "#{origin}/404.html" }.sort,
      'Sitemap does not match canonical inventory excluding 404')

atom = { 'a' => 'http://www.w3.org/2005/Atom' }
feed = xml('_site/feed.xml')
old_feed = xml('docs/baseline-assets/2026-08-08/feed.xml')
%w[id title subtitle].each do |field|
  check(feed.at_xpath("/a:feed/a:#{field}", atom).text == old_feed.at_xpath("/a:feed/a:#{field}", atom).text,
        "Feed #{field} changed")
end
check(feed.at_xpath('/a:feed/a:link[@rel="self"]', atom)['href'] == "#{origin}/feed.xml", 'Incorrect feed self URL')
Time.iso8601(feed.at_xpath('/a:feed/a:updated', atom).text)
entries = feed.xpath('/a:feed/a:entry', atom)
old_entries = old_feed.xpath('/a:feed/a:entry', atom)
check(entries.length == old_entries.length, 'Feed entry count changed')
entries.zip(old_entries).each do |entry, old|
  %w[id title published updated].each do |field|
    value = entry.at_xpath("a:#{field}", atom).text
    previous = old.at_xpath("a:#{field}", atom).text
    check(value == previous, "Feed entry #{field} changed: #{value}")
  end
  url = entry.at_xpath('a:link[@rel="alternate"]', atom)['href']
  check(url == old.at_xpath('a:link[@rel="alternate"]', atom)['href'] && urls.include?(url), "Invalid feed entry URL: #{url}")
  check(!entry.at_xpath('a:content', atom).text.strip.empty?, "Empty feed content: #{url}")
end
puts "Metadata passed: #{baseline.length} canonical/Open Graph pages, #{urls.length} sitemap URLs, #{entries.length} feed entries."
missing_previews.each { |property, count| puts "Preview coverage warning: #{count} pages without nonempty #{property}; content decisions remain separate." }
