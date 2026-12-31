require 'fileutils'
require 'digest'
require 'date'
require 'json'
require 'nokogiri'
require 'open3'
require 'tmpdir'
require 'yaml'

def check(condition, message)
  raise message unless condition
end

root = File.expand_path('..', __dir__)
check(!File.exist?(File.join(root, '_includes/comment.html')), 'Comments must continue to use the theme include')
Dir.mktmpdir('comment-render-') do |source|
  %w[_includes/comments-providers _plugins _layouts _posts _data/comments/security-test _data/comments/images-relative-vs-absolute _data/comments/dont-copy-my-referenced-assemblies _data/comments/mixing-c-and-vb-net-in-one-assembly _data/comments/wrong-xml-slug].each do |dir|
    FileUtils.mkdir_p(File.join(source, dir))
  end
  %w[_includes/comments-providers/custom.html _plugins/comment_security.rb].each do |path|
    FileUtils.cp(File.join(root, path), File.join(source, path))
  end

  config = {
    'theme' => 'minimal-mistakes-jekyll',
    'markdown' => 'kramdown',
    'comments' => { 'provider' => 'custom' },
    'defaults' => [{ 'scope' => { 'path' => '', 'type' => 'posts' }, 'values' => { 'comments' => true } }]
  }
  File.write(File.join(source, '_config.yml'), config.to_yaml)
  File.write(File.join(source, '_layouts/test.html'), "<!doctype html><html><body>{{ content }}{% include comments-providers/custom.html %}</body></html>\n")
  File.write(File.join(source, '_posts/2020-01-01-security-test.md'), "---\nlayout: test\ntitle: Security test\nslug: security-test\npermalink: /security-test/\n---\nSynthetic post.\n")
  File.write(File.join(source, '_posts/2020-01-01-images-relative-vs-absolute.md'), "---\nlayout: test\ntitle: Image test\nslug: images-relative-vs-absolute\npermalink: /image-test/\n---\nSynthetic post.\n")
  %w[dont-copy-my-referenced-assemblies mixing-c-and-vb-net-in-one-assembly wrong-xml-slug].each do |slug|
    File.write(File.join(source, "_posts/2020-01-01-#{slug}.md"), "---\nlayout: test\ntitle: XML test\nslug: #{slug}\npermalink: /#{slug}/\n---\nSynthetic post.\n")
  end

  comments = [
    { 'id' => 'dsq-1955295727', 'name' => 'Legacy 😀 <script>alert(9)</script>', 'url' => 'javascript:alert(9)',
      'message' => '<script>alert(9)</script><iframe src="https://evil.example"></iframe><img src="/files/archive/smiley_cool.gif" onerror="alert(9)"> Legacy 😀', 'date' => '2020-01-01T00:00:00Z' },
    { 'name' => 'New 😀 <script>alert(1)</script> " onmouseover="alert(2)',
      'url' => 'javascript:alert(3)', 'email' => '0123456789abcdef0123456789abcdef', 'date' => '2020-01-02T00:00:00Z',
      'message' => "Safe 😀 **bold** and [safe link](https://example.org/path).\n\n<script>alert(4)</script><iframe src=\"https://evil.example\"></iframe><img src=x onerror=\"alert(5)\">\n\n[bad](javascript:alert(6))\n\n![image](https://evil.example/image.png)\n\nText\n{: onclick=\"alert(7)\"}" },
    { 'name' => 'Quote author', 'url' => 'https://example.org/" onmouseover="alert(8)',
      'date' => '2020-01-03T00:00:00Z', 'message' => 'Second message' },
    { 'name' => 'Safe author', 'url' => 'https://example.org/profile',
      'date' => '2020-01-04T00:00:00Z', 'message' => (1..6).map { |i| "[Link #{i}](https://example.org/#{i})" }.join(' ') },
    { 'name' => 'Double Markdown 😀', 'date' => '2020-01-05T00:00:00Z',
      'message' => "Literal `<script>alert(10)</script>` and `&lt;img src=x onerror=alert(11)&gt;` 😀.\n\n[Safe link](https://example.org/double)\n\n```html\n<script>alert(12)</script>\n<img src=x onerror=alert(13)>\n```" }
  ]
  prepare_js = <<~JS
    import { readFileSync } from 'node:fs';
    import { normalizeComment, prepareComment, serializeComment } from './worker/comment-storage.ts';
    const input = JSON.parse(readFileSync(0, 'utf8'));
    const normalized = normalizeComment({ ...input, slug: 'security-test' });
    const record = await prepareComment(normalized, { id: 'fixture-id', date: input.date });
    process.stdout.write(serializeComment(record));
  JS
  comments.each_with_index do |comment, index|
    yaml = if index > 0
             data, status = Open3.capture2('node', '--input-type=module', '-e', prepare_js,
                                           stdin_data: JSON.generate(comment), chdir: root)
             check(status.success?, 'Worker comment serialization failed')
             check(!YAML.safe_load(data).key?('format'), 'Worker must not serialize a format marker')
             data
           else
             comment.to_yaml
           end
    File.write(File.join(source, "_data/comments/security-test/#{index}.yml"), yaml)
  end
  FileUtils.cp(File.join(root, '_data/comments/images-relative-vs-absolute/dsq-1955295727.yml'),
               File.join(source, '_data/comments/images-relative-vs-absolute/0.yml'))
  image_comments = [
    { 'id' => 'wrong-id', 'message' => '<img src="/files/archive/smiley_cool.gif" alt="wrong id">' },
    { 'id' => 'dsq-1955295727', 'message' => '<img src="/files/archive/other.gif" alt="wrong path">' },
    { 'id' => 'dsq-1955295727', 'message' => '<img src="/files/archive/smiley_cool.gif" alt="injected" border="1" srcset="https://evil.example/x 2x" onerror="alert(1)" title="discard">' }
  ]
  image_comments.each_with_index do |comment, index|
    comment.merge!('name' => 'Fixture', 'date' => "2020-01-0#{index + 2}T00:00:00Z")
    File.write(File.join(source, "_data/comments/images-relative-vs-absolute/#{index + 1}.yml"), comment.to_yaml)
  end

  xml_slug = 'dont-copy-my-referenced-assemblies'
  exec_slug = 'mixing-c-and-vb-net-in-one-assembly'
  xml_file = '_data/comments/dont-copy-my-referenced-assemblies/comment-1661370275621.yml'
  exec_file = '_data/comments/mixing-c-and-vb-net-in-one-assembly/dsq-1955296083.yml'
  FileUtils.cp(File.join(root, xml_file), File.join(source, "_data/comments/#{xml_slug}/original.yml"))
  FileUtils.cp(File.join(root, exec_file), File.join(source, "_data/comments/#{exec_slug}/original.yml"))
  FileUtils.cp(File.join(root, xml_file), File.join(source, '_data/comments/wrong-xml-slug/original.yml'))
  xml_original = YAML.safe_load_file(File.join(root, xml_file), permitted_classes: [Time, Date], aliases: false)
  exec_original = YAML.safe_load_file(File.join(root, exec_file), permitted_classes: [Time, Date], aliases: false)
  xml_tampered = xml_original.merge('message' => xml_original['message'] + "\n\n<script>alert(1)</script><img src=x onerror=alert(2)>", 'date' => '2023-01-01T00:00:00Z')
  exec_tampered = exec_original.merge('message' => exec_original['message'] + ' <script>alert(1)</script><img src=x onerror=alert(2)>', 'date' => '2023-01-01T00:00:00Z')
  File.write(File.join(source, "_data/comments/#{xml_slug}/tampered.yml"), xml_tampered.to_yaml)
  File.write(File.join(source, "_data/comments/#{exec_slug}/tampered.yml"), exec_tampered.to_yaml)
  example = { 'name' => 'Example', 'date' => '2024-01-01T00:00:00Z',
              'message' => "Inline `<Target>` and `<exec>`.\n\n```xml\n<Target><Copy /></Target>\n```\n\n<script>alert(1)</script><img src=x onerror=alert(2)>" }
  File.write(File.join(source, "_data/comments/#{xml_slug}/example.yml"), example.to_yaml)

  output, status = Open3.capture2e({ 'JEKYLL_ENV' => 'production' }, 'bundle', 'exec', 'jekyll', 'build',
                                  '--strict_front_matter', '--source', source, '--destination', File.join(source, '_site'), chdir: root)
  check(status.success?, "Isolated production Jekyll build failed:\n#{output}")
  page = Nokogiri::HTML(File.read(File.join(source, '_site/security-test/index.html')))
  rendered = page.css('#static-comments .js-comment')
  check(rendered.length == comments.length, "Expected #{comments.length} rendered comments, got #{rendered.length}")
  legacy, unsafe, quoted, safe, double_markdown = rendered
  check(legacy.at_css('.comment__author')&.text&.include?(comments[0]['name']), 'Legacy author text or emoji was lost')
  check(legacy.at_css('[itemprop="text"]')&.text&.include?('Legacy 😀'), 'Legacy message emoji was lost')
  check(!legacy.at_css('.comment__author a'), 'Legacy JavaScript author URL became a link')
  check(!legacy.at_css('[itemprop="text"] img'), 'Smiley was allowed on the wrong slug')
  check(unsafe.at_css('.comment__author')&.text&.include?(comments[1]['name']), 'New author text was lost or interpreted as markup')
  check(!unsafe.at_css('.comment__author a'), 'JavaScript author URL became a link')
  check(!quoted.at_css('[onmouseover]'), 'Quote injection created an attribute')
  check(safe.at_css('.comment__author a')&.[]('href') == 'https://example.org/profile', 'Safe author URL was lost')
  check(safe.at_css('.comment__author a')&.[]('rel') == 'external nofollow', 'Pinned theme comment include was not used')
  expected_hash = Digest::SHA256.hexdigest(comments[1]['email'].downcase.strip)
  check(unsafe.at_css('.comment__avatar')['src'] == "/avatars/#{expected_hash}", 'SHA-256 Gravatar identifier was not preserved')
  check(safe.at_css('.comment__avatar')['src'] == '/avatars/default', 'Empty email must use the proxied theme default avatar')

  rendered.each do |comment|
    check(!comment.at_css('script, iframe, object, embed, svg'), 'Active content appeared in a new comment')
    check(comment.css('*').none? { |node| node.attribute_nodes.any? { |attribute| attribute.name.downcase.start_with?('on') } }, 'Event handler appeared in a new comment')
    check(comment.css('[href], [src]').none? { |node| [node['href'], node['src']].compact.any? { |url| url.match?(/\A\s*(?:javascript|data|vbscript):/i) } }, 'Unsafe URL appeared in a new comment')
    check(comment.at_css('.comment__avatar')&.[]('src')&.start_with?('/avatars/'), 'Proxied Gravatar markup missing')
    check(comment.at_css('.comment__date time[datetime]'), 'Comment date markup missing')
  end
  message = unsafe.at_css('[itemprop="text"]')
  check(message, 'New comment message is missing')
  check(message.text.include?('Safe 😀'), 'New comment message emoji was lost')
  check(!message.at_css('img'), 'Image appeared in new comment message')
  check(message.at_css('strong')&.text == 'bold', 'Safe Markdown emphasis was lost')
  check(message.at_css('a[href="https://example.org/path"]')&.text == 'safe link', 'Safe Markdown link was lost')
  check(safe.css('[itemprop="text"] a[href]').length == 5, 'Rendered comments must contain at most five active links')
  double_message = double_markdown.at_css('[itemprop="text"]')
  check(double_message.text.include?('😀'), 'Double-Markdown message emoji was lost')
  check(double_message.at_css('a[href="https://example.org/double"]')&.text == 'Safe link', 'Double-Markdown safe link was lost')
  check(double_message.css('code').any? { |node| node.text == '<script>alert(10)</script>' }, 'Inline script example changed or became markup')
  check(double_message.css('code').any? { |node| node.text == '&lt;img src=x onerror=alert(11)&gt;' }, 'Encoded inline HTML example changed or became markup')
  check(double_message.at_css('pre code')&.text == "<script>alert(12)</script>\n<img src=x onerror=alert(13)>\n", 'Fenced HTML example changed or became markup')
  check(!double_message.at_css('script, img, iframe, object, embed, svg, math'), 'Double-Markdown examples became active elements')
  stored = YAML.safe_load_file(File.join(source, '_data/comments/security-test/4.yml'))
  check(stored['message'] == comments[4]['message'], 'Rendering changed the original double-Markdown message')

  image_page = Nokogiri::HTML(File.read(File.join(source, '_site/image-test/index.html')))
  image_rendered = image_page.css('#static-comments .js-comment')
  check(image_rendered.length == 4, 'Image test comments missing')
  historical, wrong_id, wrong_path, injected = image_rendered
  expected_image_example = '<img alt="Cool" src="/files/archive/smiley_cool.gif" border="0" />'
  check(historical.at_css('[itemprop="text"] code')&.text == expected_image_example, 'Historical HTML example was not preserved as literal code')
  [historical, wrong_id, wrong_path, injected].each do |comment|
    check(!comment.at_css('[itemprop="text"] img'), 'Image appeared in a comment')
  end

  xml_page = Nokogiri::HTML(File.read(File.join(source, "_site/#{xml_slug}/index.html")))
  xml_comments = xml_page.css('#static-comments .js-comment')
  check(xml_comments.length == 3, 'XML test comments missing')
  original_xml, changed_xml, example_xml = xml_comments
  expected_xml = <<~XML.chomp
    <Target Name="ClearReferenceCopyLocalPaths" AfterTargets="ResolveAssemblyReferences" Condition="$(OutDir.EndsWith('plugins\\'))">
      <Copy SourceFiles="@(ReferenceCopyLocalPaths)" DestinationFolder="$(OutDir).." />
      <ItemGroup>
        <ReferenceCopyLocalPaths Remove="@(ReferenceCopyLocalPaths)" />
      </ItemGroup>
    </Target>
  XML
  xml_message = original_xml.at_css('[itemprop="text"]')
  check(xml_message.at_css('pre > code')&.text == expected_xml, 'Historical XML block changed or was lost')
  check(xml_message.text.include?('Take care to use DestinationFolder, not DestinationFiles.'), 'Historical XML surrounding prose was lost')
  check(!changed_xml.at_css('[itemprop="text"] pre > code'), 'Tampered duplicate ID bypassed the XML fingerprint')
  wrong_page = Nokogiri::HTML(File.read(File.join(source, '_site/wrong-xml-slug/index.html')))
  wrong_xml = wrong_page.at_css('#static-comments .js-comment')
  check(wrong_xml && !wrong_xml.at_css('[itemprop="text"] pre > code'), 'XML was preserved on the wrong slug')
  check(example_xml.css('[itemprop="text"] code').any? { |node| node.text == '<Target>' }, 'Inline XML example was lost')
  check(example_xml.css('[itemprop="text"] code').any? { |node| node.text == '<exec>' }, 'Inline exec example was lost')
  check(example_xml.at_css('[itemprop="text"] pre code')&.text == "<Target><Copy /></Target>\n", 'Fenced XML example was lost')

  exec_page = Nokogiri::HTML(File.read(File.join(source, "_site/#{exec_slug}/index.html")))
  exec_comments = exec_page.css('#static-comments .js-comment')
  check(exec_comments.length == 2, 'Exec test comments missing')
  original_exec, changed_exec = exec_comments
  exec_text = original_exec.at_css('[itemprop="text"] p')&.text
  check(exec_text == exec_original['message'].sub("doesn't", 'doesn’t'), "Historical exec prose changed or was lost: #{exec_text.inspect}")
  check(!changed_exec.at_css('[itemprop="text"]')&.text&.include?('<exec>'), 'Tampered duplicate ID bypassed the exec fingerprint')
  (xml_comments.to_a + [wrong_xml] + exec_comments.to_a).each do |comment|
    check(!comment.at_css('[itemprop="text"] target, [itemprop="text"] copy, [itemprop="text"] exec, [itemprop="text"] script, [itemprop="text"] img'), 'XML or active content became markup')
    check(comment.css('[itemprop="text"] *').none? { |node| node.attribute_nodes.any? { |attribute| attribute.name.downcase.start_with?('on') } }, 'Event handler appeared in an XML fixture')
  end

  output, status = Open3.capture2e({ 'JEKYLL_ENV' => 'production' }, 'bundle', 'exec', 'jekyll', 'build', '--safe',
                                  '--strict_front_matter', '--source', source, '--destination', File.join(source, '_safe'), chdir: root)
  check(status.success?, "Safe-mode Jekyll build failed:\n#{output}")
  safe_page = Nokogiri::HTML(File.read(File.join(source, '_safe/security-test/index.html')))
  safe_comments = safe_page.css('#static-comments .js-comment')
  check(safe_comments.empty?, 'Comments must not render when the security plugin is disabled')
  safe_image_page = Nokogiri::HTML(File.read(File.join(source, '_safe/image-test/index.html')))
  check(safe_image_page.css('#static-comments .js-comment').empty?, 'Historical and image comments must not render in safe mode')
  [xml_slug, exec_slug, 'wrong-xml-slug'].each do |slug|
    safe_xml_page = Nokogiri::HTML(File.read(File.join(source, "_safe/#{slug}/index.html")))
    check(safe_xml_page.css('#static-comments .js-comment').empty?, 'Historical XML comments must not render in safe mode')
  end

  attacks = {
    'JavaScript link' => '[click](javascript:alert(1))',
    'event handler' => "[click](https://example.org)\n{: onclick=\"alert(1)\"}",
    'image' => '![image](https://evil.example/image.png)',
    'six links' => (1..6).map { |i| "[Link #{i}](https://example.org/#{i})" }.join(' '),
    'fallback escape' => '[click](javascript:alert(1)) </code></pre><script>alert(14)</script><img src=x onerror=alert(15)>'
  }
  [false, true].each do |parse_html|
    settings = config.merge('kramdown' => { 'parse_block_html' => parse_html, 'parse_span_html' => parse_html })
    File.write(File.join(source, '_config.yml'), settings.to_yaml)
    attacks.each do |label, payload|
      attack = { 'name' => 'Attack', 'date' => '2020-01-06T00:00:00Z',
                 'message' => "{::nomarkdown}\n#{payload}\n{:/nomarkdown}" }
      File.write(File.join(source, '_data/comments/security-test/5.yml'), attack.to_yaml)
      output, status = Open3.capture2e({ 'JEKYLL_ENV' => 'production' }, 'bundle', 'exec', 'jekyll', 'build',
                                      '--strict_front_matter', '--source', source, '--destination', File.join(source, '_attack'), chdir: root)
      check(status.success?, "Double-Markdown #{label} (parse HTML #{parse_html}) build failed:\n#{output}")
      attack_page = Nokogiri::HTML(File.read(File.join(source, '_attack/security-test/index.html')))
      attack_message = attack_page.css('#static-comments .js-comment').last&.at_css('[itemprop="text"]')
      check(attack_message&.at_css('pre > code')&.text == attack['message'], "Double-Markdown #{label} (parse HTML #{parse_html}) fallback changed the original text")
      check(!attack_message.at_css('a[href], img, script, iframe, object, embed, svg, math'), "Double-Markdown #{label} fallback contains active markup")
      check(attack_message.css('*').none? { |node| node.attribute_nodes.any? { |attribute| attribute.name.downcase.start_with?('on') } },
            "Double-Markdown #{label} fallback contains an event handler")
    end
  end

  plugin_path = File.join(source, '_plugins/comment_security.rb')
  plugin_source = File.read(plugin_path)
  %w[safe_comment_markdown safe_comment_url safe_comment_gravatar proxy_comment_avatar].each do |filter|
    File.write(plugin_path, plugin_source + "\nmodule CommentSecurityFilters\n  undef_method :#{filter}\nend\n")
    output, status = Open3.capture2e({ 'JEKYLL_ENV' => 'production' }, 'bundle', 'exec', 'jekyll', 'build',
                                    '--strict_front_matter', '--source', source, '--destination', File.join(source, '_missing_filter'), chdir: root)
    check(status.success?, "Build with missing #{filter} failed:\n#{output}")
    missing_page = Nokogiri::HTML(File.read(File.join(source, '_missing_filter/security-test/index.html')))
    check(missing_page.css('#static-comments .js-comment').empty?, "Comments rendered without #{filter}")
  end
  puts "Comment rendering security checks passed (#{rendered.length + image_rendered.length + xml_comments.length + exec_comments.length + 1} comments)."
end
