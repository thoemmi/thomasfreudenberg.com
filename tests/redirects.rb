require 'csv'
require 'json'
require 'nokogiri'
require 'uri'

# Validate generated files, not HTTP status codes on the future hosting platform.
def check(condition, message)
  raise message unless condition
end

def built_page(path)
  file = "_site#{path}#{'index.html' if path.end_with?('/')}"
  Nokogiri::HTML(File.read(file))
end

baseline = CSV.read('docs/redirects-baseline-2026-08-08.csv', headers: true)
retired = File.readlines('tests/retired-paths.txt', chomp: true)
baseline.delete_if { |row| retired.include?(row['legacy_path']) }
paths = baseline.map { |row| row['legacy_path'] }
check(paths.uniq.length == paths.length, 'Duplicate legacy paths in baseline')
baseline.each do |row|
  path, target = row.values_at('legacy_path', 'target_url')
  page = built_page(path)
  canonical = page.css('link[rel="canonical"]')
  check(canonical.length == 1 && canonical.first['href'] == target, "Redirect canonical mismatch: #{path}")
  refresh = page.css('meta[http-equiv="refresh"]')
  check(refresh.length == 1 && refresh.first['content'] == "0; url=#{target}", "Meta refresh mismatch: #{path}")
  check(page.css('script').any? { |script| script.text.strip == "location=#{JSON.generate(target)}" },
        "JavaScript redirect mismatch: #{path}")
  check(page.css('a').any? { |link| link['href'] == target }, "Missing fallback link: #{path}")
  check(page.at_css('meta[name="robots"]')&.[]('content') == 'noindex', "Missing redirect noindex: #{path}")

  uri = URI(target)
  check(uri.scheme == 'https' && uri.host == 'thomasfreudenberg.com', "Unexpected target origin: #{target}")
  destination = built_page(uri.path)
  check(destination.at_css('meta[http-equiv="refresh"]').nil?, "Redirect chain: #{path}")
  check(destination.at_css('link[rel="canonical"]')&.[]('href') == target, "Target canonical mismatch: #{path}")
end
puts "Redirects passed: #{baseline.length} legacy paths to #{baseline.map { |row| row['target_url'] }.uniq.length} existing canonical pages."
