require 'jekyll'
require 'nokogiri'
require_relative '../_plugins/comment_security'

site = Jekyll::Site.new(Jekyll.configuration('quiet' => true))
site.read
filter = Object.new.extend(CommentSecurityFilters)
filter.instance_variable_set(:@context, Struct.new(:registers).new({ site: site }))
converter = site.find_converter_instance(Jekyll::Converters::Markdown)
checked = 0

site.data.fetch('comments').each do |slug, comments|
  comments.each do |key, comment|
    first = filter.safe_comment_markdown(comment['message'], comment['id'] || comment['_id'], slug)
    second = converter.convert(first)
    before = Nokogiri::HTML5.fragment(first).to_html
    after = Nokogiri::HTML5.fragment(second).to_html
    raise "Theme Markdown changed a historical comment: #{slug}/#{key}" unless before == after

    checked += 1
  end
end
raise "Historical comments missing: #{checked}" if checked < 478

image_comment = site.data.fetch('comments').fetch('images-relative-vs-absolute').fetch('dsq-1955295727')
image_source = image_comment.fetch('message')
expected_tag = '<img alt="Cool" src="/files/archive/smiley_cool.gif" border="0" />'
correct = Nokogiri::HTML5.fragment(filter.safe_comment_markdown(image_source, 'dsq-1955295727', 'images-relative-vs-absolute'))
raise 'Historical image example was lost' unless correct.at_css('code')&.text == expected_tag
[
  [image_source, 'wrong-id', 'images-relative-vs-absolute'],
  [image_source, 'dsq-1955295727', 'wrong-slug'],
  [image_source + '<script>alert(1)</script><img src=x onerror=alert(2)>', 'dsq-1955295727', 'images-relative-vs-absolute']
].each do |source, id, slug|
  result = Nokogiri::HTML5.fragment(filter.safe_comment_markdown(source, id, slug))
  raise 'Historical image exception bypassed' if result.at_css('code, img, script')
end

puts "Theme Markdown round-trip passed: #{checked} historical comments."
